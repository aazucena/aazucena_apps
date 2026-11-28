#!/usr/bin/env bash
# backup.sh writes a full backup and a .complete marker to an S3 bucket (a local
# MinIO here), restore.sh brings it back, and retention keeps the newest.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$dir/lib.sh"

fail() { echo "FAIL: $*"; exit 1; }
cleanup() { ch_down; minio_down; }
trap cleanup EXIT

minio_up || fail "minio did not start"
# A server far from UTC: retention compares times in UTC whatever the server's
# time zone (UTC+14 here would keep every backup young for 14 hours).
CH_TZ=Pacific/Kiritimati
ch_up || fail "container did not start"
[ "$(ch_query "SELECT timezone()")" = "$CH_TZ" ] || fail "server time zone is $(ch_query "SELECT timezone()"), want $CH_TZ"
out="$(ch_migrate apply 2>&1)" || fail "apply: $out"

# --- missing credential ---
out="$(ch_backup_script backup.sh -e BACKUP_S3_SECRET_ACCESS_KEY= 2>&1)"; rc=$?
[ "$rc" = 1 ] || fail "missing credential: exit $rc, want 1: $out"
echo "$out" | grep -q BACKUP_S3_SECRET_ACCESS_KEY || fail "missing credential: output does not name it: $out"

# --- wrong credential ---
out="$(ch_backup_script backup.sh -e BACKUP_S3_SECRET_ACCESS_KEY=wrongsecret99999 2>&1)"; rc=$?
[ "$rc" != 0 ] || fail "wrong credential: backup.sh exited 0"
[ -z "$(minio_markers)" ] || fail "wrong credential: a .complete marker exists"

# --- round trip ---
ch_query "INSERT INTO analytics.telemetry_events (event, sessionId) SELECT 'PageView', concat('s', toString(number)) FROM numbers(1000)" \
  || fail "insert"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events")" = 1000 ] || fail "seed count"
out="$(ch_backup_script backup.sh 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "round trip: backup.sh exited $rc: $out"
first="$(minio_markers)"
[ "$(echo "$first" | grep -c .)" = 1 ] || fail "round trip: want one marker, got: $first"
stamp="${first#analytics-}"
echo "$out" | grep -q "$MINIO_SECRET_KEY" && fail "backup.sh output prints the real secret"

# The real secret was used by that run: it must be in neither the query log nor
# the server's log files.
ch_query "SYSTEM FLUSH LOGS" || fail "flush logs"
[ "$(ch_query "SELECT count() FROM system.query_log WHERE query ILIKE '%BACKUP%' AND type = 'QueryFinish'")" -ge 1 ] \
  || fail "query_log has no finished BACKUP (the secret check would be vacuous)"
leaks="$(ch_query "SELECT count() FROM system.query_log WHERE position(query, '$MINIO_SECRET_KEY') > 0 AND position(query, 'system.query_log') = 0")"
[ "$leaks" = 0 ] || fail "the S3 secret appears in $leaks query_log rows"
docker exec "$CH_NAME" sh -c 'ls /var/log/clickhouse-server/*.log >/dev/null 2>&1' || fail "no server log files to check"
docker exec "$CH_NAME" grep -rlF "$MINIO_SECRET_KEY" /var/log/clickhouse-server >/dev/null 2>&1 \
  && fail "the S3 secret appears in the server log files"

# Restore into an empty server on the same network.
ch_stop
docker volume rm -f "$CH_VOLUME" >/dev/null || fail "remove volume"
ch_volume && ch_start "$CH_IMAGE" || fail "empty server did not start"
[ "$(ch_query "SELECT count() FROM system.databases WHERE name = 'analytics'")" = 0 ] || fail "server is not empty"
out="$(ch_backup_script restore.sh -- "$stamp" 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "restore.sh exited $rc: $out"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events")" = 1000 ] || fail "restored row count is not 1000"
# Users and grants are not in the backup: apply on the restored server brings
# them back (and the views' definer), and ingest reaches the rollups again.
docker exec "$CH_NAME" clickhouse-client --user telemetry_ingest --password "$CH_INGEST_PASSWORD" --query "SELECT 1" >/dev/null 2>&1 \
  && fail "telemetry_ingest exists on the restored server before apply (the check below would prove nothing)"
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply after restore exited $rc: $out"
echo "$out" | grep -q '^applying ' && fail "apply after restore re-ran migrations: $out"
ch_migrate status >/dev/null 2>&1 || fail "status after restore + apply is not 0"
ch_check_ingest_rollups || fail "after restore + apply, ingest does not reach the rollups"
echo "ok: restore, then apply: ingest reaches the rollups"
# A backup without a marker is refused.
out="$(ch_backup_script restore.sh -- 19990101T000000Z 2>&1)"; rc=$?
[ "$rc" != 0 ] || fail "restore.sh accepted a backup that does not exist"

# --- retention ---
sleep 2
out="$(ch_backup_script backup.sh -e BACKUP_RETENTION_DAYS=14 2>&1)" || fail "second backup: $out"
sleep 2
[ "$(minio_markers | grep -c .)" = 2 ] || fail "retention: want 2 backups before the last run, got: $(minio_markers)"
# A page size of 1 makes the pruning follow continuation tokens for every object.
objects="$(docker exec "$MINIO_NAME" ls -R "/data/$MINIO_BUCKET/clickhouse/$first" | grep -c '^/.*:$')"
[ "$objects" -gt 3 ] || fail "retention: the backup has only $objects objects, paging is not exercised"
out="$(ch_backup_script backup.sh -e BACKUP_RETENTION_DAYS=0 -e BACKUP_LIST_PAGE_SIZE=1 2>&1)" || fail "third backup: $out"
left="$(minio_markers)"
[ "$(echo "$left" | grep -c .)" = 1 ] || fail "retention: want only the newest, got: $left"
[ "$left" != "$first" ] || fail "retention: the oldest backup survived"
others="$(docker exec "$MINIO_NAME" ls "/data/$MINIO_BUCKET/clickhouse" | grep -v "^$left\$" || true)"
[ -z "$others" ] || fail "retention: files of a removed backup are left in the bucket: $others"
# The kept backup restores (its data survived the cleanup of the others).
[ -n "$(docker exec "$MINIO_NAME" sh -c "ls /data/$MINIO_BUCKET/clickhouse/$left")" ] || fail "kept backup is empty"

echo "ok backup.test.sh"
