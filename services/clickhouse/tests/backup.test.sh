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
ch_up || fail "container did not start"
out="$(ch_migrate apply 2>&1)" || fail "apply: $out"

# --- missing credential ---
out="$(ch_backup_script backup.sh -e BACKUP_S3_SECRET_ACCESS_KEY= 2>&1)"; rc=$?
[ "$rc" = 1 ] || fail "missing credential: exit $rc, want 1: $out"
echo "$out" | grep -q BACKUP_S3_SECRET_ACCESS_KEY || fail "missing credential: output does not name it: $out"

# --- wrong credential ---
out="$(ch_backup_script backup.sh -e BACKUP_S3_SECRET_ACCESS_KEY=wrongsecret99999 2>&1)"; rc=$?
[ "$rc" != 0 ] || fail "wrong credential: backup.sh exited 0"
[ -z "$(minio_markers)" ] || fail "wrong credential: a .complete marker exists"
echo "$out" | grep -q "$MINIO_SECRET_KEY" && fail "output prints the real secret"

# --- round trip ---
ch_query "INSERT INTO analytics.telemetry_events (event, sessionId) SELECT 'PageView', concat('s', toString(number)) FROM numbers(1000)" \
  || fail "insert"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events")" = 1000 ] || fail "seed count"
out="$(ch_backup_script backup.sh 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "round trip: backup.sh exited $rc: $out"
first="$(minio_markers)"
[ "$(echo "$first" | grep -c .)" = 1 ] || fail "round trip: want one marker, got: $first"
stamp="${first#analytics-}"

# Restore into an empty server on the same network.
ch_stop
docker volume rm -f "$CH_VOLUME" >/dev/null || fail "remove volume"
ch_volume && ch_start "$CH_IMAGE" || fail "empty server did not start"
[ "$(ch_query "SELECT count() FROM system.databases WHERE name = 'analytics'")" = 0 ] || fail "server is not empty"
out="$(ch_backup_script restore.sh -- "$stamp" 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "restore.sh exited $rc: $out"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events")" = 1000 ] || fail "restored row count is not 1000"
# A backup without a marker is refused.
out="$(ch_backup_script restore.sh -- 19990101T000000Z 2>&1)"; rc=$?
[ "$rc" != 0 ] || fail "restore.sh accepted a backup that does not exist"

# --- retention ---
sleep 2
out="$(ch_backup_script backup.sh -e BACKUP_RETENTION_DAYS=14 2>&1)" || fail "second backup: $out"
sleep 2
[ "$(minio_markers | grep -c .)" = 2 ] || fail "retention: want 2 backups before the last run, got: $(minio_markers)"
out="$(ch_backup_script backup.sh -e BACKUP_RETENTION_DAYS=0 2>&1)" || fail "third backup: $out"
left="$(minio_markers)"
[ "$(echo "$left" | grep -c .)" = 1 ] || fail "retention: want only the newest, got: $left"
[ "$left" != "$first" ] || fail "retention: the oldest backup survived"
others="$(docker exec "$MINIO_NAME" ls "/data/$MINIO_BUCKET/clickhouse" | grep -v "^$left\$" || true)"
[ -z "$others" ] || fail "retention: files of a removed backup are left in the bucket: $others"
# The kept backup restores (its data survived the cleanup of the others).
[ -n "$(docker exec "$MINIO_NAME" sh -c "ls /data/$MINIO_BUCKET/clickhouse/$left")" ] || fail "kept backup is empty"

echo "ok backup.test.sh"
