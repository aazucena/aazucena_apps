#!/usr/bin/env bash
# Restore the analytics database from a complete backup in the bucket.
#   restore.sh <timestamp>      e.g. 20261128T031500Z (the analytics-<timestamp> name)
# Run it against an empty server (no analytics database). Same environment as
# backup.sh: CLICKHOUSE_HOST/USER/PASSWORD and BACKUP_S3_*. The service users and
# grants are not part of the backup; run migrate.sh apply afterwards.
set -euo pipefail
shopt -s inherit_errexit

die() { echo "restore: $*" >&2; exit 1; }

stamp="${1:-}"
[[ "$stamp" =~ ^[0-9]{8}T[0-9]{6}Z$ ]] || die "usage: restore.sh <timestamp> (like 20261128T031500Z)"
for v in BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY_ID BACKUP_S3_SECRET_ACCESS_KEY; do
  [ -n "${!v:-}" ] || die "missing $v"
done
ENDPOINT="${BACKUP_S3_ENDPOINT%/}"
BUCKET="$BACKUP_S3_BUCKET"
CH_HOST="${CLICKHOUSE_HOST:-localhost}"
for v in "$ENDPOINT" "$BUCKET"; do
  [[ "$v" =~ ^[A-Za-z0-9:/._-]+$ ]] || die "endpoint or bucket has characters that are not allowed"
done
[[ "$BACKUP_S3_ACCESS_KEY_ID$BACKUP_S3_SECRET_ACCESS_KEY" != *[\'\\\"]* ]] \
  || die "credentials contain a quote or backslash"

url="$ENDPOINT/$BUCKET/clickhouse/analytics-$stamp"
creds="'$BACKUP_S3_ACCESS_KEY_ID', '$BACKUP_S3_SECRET_ACCESS_KEY'"
sql() { clickhouse-client --host "$CH_HOST" --multiquery; }

# A backup without the marker never finished.
marker="$(sql <<SQL
SELECT count() FROM s3('$url/.complete', $creds, 'TSVRaw', 'x String')
SQL
)" || die "cannot read analytics-$stamp from the bucket"
[ "$marker" = 1 ] || die "analytics-$stamp has no .complete marker"

echo "restore: analytics-$stamp -> $CH_HOST"
sql <<SQL || die "RESTORE failed"
RESTORE DATABASE analytics FROM S3('$url', $creds)
SQL
echo "restore: done"
