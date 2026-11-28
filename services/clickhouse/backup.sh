#!/usr/bin/env bash
# Full backup of the analytics database to an S3-compatible bucket (a Railway
# storage bucket in production), then retention. Runs wherever clickhouse-client
# and curl can reach the server and the bucket (a Railway cron service).
#
# Connection: CLICKHOUSE_HOST (default localhost), CLICKHOUSE_USER,
# CLICKHOUSE_PASSWORD (read by clickhouse-client from the environment).
# Bucket: BACKUP_S3_ENDPOINT (https://host, path style), BACKUP_S3_BUCKET,
# BACKUP_S3_ACCESS_KEY_ID, BACKUP_S3_SECRET_ACCESS_KEY, BACKUP_RETENTION_DAYS
# (default 14), BACKUP_S3_REGION (default us-east-1).
#
# Layout: <endpoint>/<bucket>/clickhouse/analytics-<UTC timestamp>/ holds the
# backup; the ".complete" object inside is written only after BACKUP succeeded.
# A backup without it is never counted as good, and the newest complete backup
# is never removed. Secrets travel on stdin, never on a command line.
set -euo pipefail
shopt -s inherit_errexit

die() { echo "backup: $*" >&2; exit 1; }

for v in BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY; do
  [ -n "${!v:-}" ] || die "missing $v"
done
RETENTION="${BACKUP_RETENTION_DAYS:-14}"
[[ "$RETENTION" =~ ^[0-9]+$ ]] || die "BACKUP_RETENTION_DAYS must be a whole number"
REGION="${BACKUP_S3_REGION:-us-east-1}"
ENDPOINT="${BACKUP_S3_ENDPOINT%/}"
BUCKET="$BACKUP_S3_BUCKET"
CH_HOST="${CLICKHOUSE_HOST:-localhost}"
PREFIX="clickhouse"
for v in "$ENDPOINT" "$BUCKET"; do
  [[ "$v" =~ ^[A-Za-z0-9:/._-]+$ ]] || die "endpoint or bucket has characters that are not allowed"
done
[[ "$BACKUP_S3_ACCESS_KEY_ID$BACKUP_S3_SECRET_ACCESS_KEY" != *[\'\\\"]* ]] \
  || die "credentials contain a quote or backslash"

now="$(date -u +%s)"
cutoff_epoch=$((now - RETENTION * 86400))
cutoff="$(date -u -d "@$cutoff_epoch" '+%Y-%m-%d %H:%M:%S')"
cutoff_name="analytics-$(date -u -d "@$cutoff_epoch" +%Y%m%dT%H%M%SZ)"
stamp="$(date -u -d "@$now" +%Y%m%dT%H%M%SZ)"
name="analytics-$stamp"
url="$ENDPOINT/$BUCKET/$PREFIX/$name"
creds="'$BACKUP_S3_ACCESS_KEY_ID', '$BACKUP_S3_SECRET_ACCESS_KEY'"

# SQL goes through stdin so the credentials never reach argv.
sql() { clickhouse-client --host "$CH_HOST" --multiquery; }

echo "backup: analytics -> $BUCKET/$PREFIX/$name"
sql <<SQL || die "BACKUP failed (no .complete marker written)"
BACKUP DATABASE analytics TO S3('$url', $creds)
SQL

sql <<SQL || die "backup finished but the .complete marker could not be written"
INSERT INTO FUNCTION s3('$url/.complete', $creds, 'TSVRaw') SETTINGS s3_truncate_on_insert = 1 SELECT 'complete'
SQL
echo "backup: complete $name"

# --- retention -------------------------------------------------------------
# Complete backups are the ones with a marker; list them through the s3 table
# function (the marker's _time is its upload time, printed in UTC to compare
# with the cutoff whatever the server's time zone).
list_complete() {
  sql <<SQL
SELECT splitByChar('/', _path)[-2] AS name, toString(_time, 'UTC') AS t
FROM s3('$ENDPOINT/$BUCKET/$PREFIX/analytics-*/.complete', $creds, 'TSVRaw', 'x String')
ORDER BY name FORMAT TSV
SQL
}

# curl signs with SigV4; its config comes from stdin to keep the secret off argv.
s3curl() {
  local method="$1" path="$2"
  shift 2
  curl -fsS --aws-sigv4 "aws:amz:$REGION:s3" -K - -X "$method" "$@" "$ENDPOINT$path" <<CFG
user = "$BACKUP_S3_ACCESS_KEY_ID:$BACKUP_S3_SECRET_ACCESS_KEY"
header = "x-amz-content-sha256: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
CFG
}

urlencode() {
  local i c out=""
  for ((i = 0; i < ${#1}; i++)); do
    c="${1:i:1}"
    case "$c" in
      [A-Za-z0-9._~-]) out+="$c" ;;
      *) out+="$(printf '%%%02X' "'$c")" ;;
    esac
  done
  printf '%s' "$out"
}

# Every key under a backup, following continuation tokens until the listing is
# complete. BACKUP_LIST_PAGE_SIZE (default 1000, the S3 maximum) is internal;
# tests lower it to prove the paging.
list_keys() {
  local n="$1" page token="" more="true" query
  while [ "$more" = true ]; do
    query="list-type=2&max-keys=${BACKUP_LIST_PAGE_SIZE:-1000}&prefix=$(urlencode "$PREFIX/$n/")"
    [ -z "$token" ] || query+="&continuation-token=$(urlencode "$token")"
    page="$(s3curl GET "/$BUCKET?$query")" || return 1
    grep -o '<Key>[^<]*</Key>' <<<"$page" | sed -e 's#<Key>##' -e 's#</Key>##' || true
    if grep -q '<IsTruncated>true</IsTruncated>' <<<"$page"; then
      token="$(grep -o '<NextContinuationToken>[^<]*</NextContinuationToken>' <<<"$page" | sed -e 's#<[^>]*>##g' -e 's/&amp;/\&/g')"
      [ -n "$token" ] || return 1
    else
      more=false
    fi
  done
}

# Data objects first, the .complete marker last: until every object is gone the
# backup stays listed, and a failed delete stops here and leaves it so.
delete_backup() {
  local n="$1" keys key
  keys="$(list_keys "$n")" || die "cannot list $n"
  while read -r key; do
    [ -n "$key" ] || continue
    [ "$key" != "$PREFIX/$n/.complete" ] || continue
    s3curl DELETE "/$BUCKET/$key" >/dev/null || die "cannot delete $key (marker kept)"
  done <<<"$keys"
  s3curl DELETE "/$BUCKET/$PREFIX/$n/.complete" >/dev/null || die "cannot delete the marker of $n"
  echo "backup: removed $n"
}

complete="$(list_complete)" || die "cannot list backups"
newest="$(cut -f1 <<<"$complete" | tail -n 1)"
while IFS=$'\t' read -r n t; do
  [ -n "$n" ] || continue
  [ "$n" != "$newest" ] || continue
  [[ "$n" < "$cutoff_name" && "$t" < "$cutoff" ]] || continue
  delete_backup "$n"
done <<<"$complete"
echo "backup: done"
