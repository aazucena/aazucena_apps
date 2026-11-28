#!/usr/bin/env bash
# Async inserts replace the Buffer table: ingest writes telemetry_events
# directly, and V010 drops the buffer only once it holds no rows and nothing
# has written it for 10 minutes.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$dir/lib.sh"

fail() { echo "FAIL: $*"; exit 1; }
trap ch_down EXIT

ch_up || fail "container did not start"

# Apply everything before V010, so the buffer drop stays pending.
out="$(ch_migrate apply --to V009 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply --to V009 exited $rc: $out"
[ "$(ch_query "SELECT arrayStringConcat(groupArray(version), ' ') FROM (SELECT DISTINCT version FROM analytics.schema_migrations ORDER BY version)")" = "V001 V002 V003 V004 V005 V006 V007 V008 V009" ] \
  || fail "apply --to V009 did not record V001..V009"

# ── ingest writes telemetry directly ─────────────────────────────────────────
docker exec "$CH_NAME" clickhouse-client --user telemetry_ingest --password "$CH_INGEST_PASSWORD" \
  --query "INSERT INTO analytics.telemetry_events (event, sessionId) SETTINGS async_insert=1, wait_for_async_insert=1 VALUES ('PageView', 'direct')" \
  || fail "telemetry_ingest cannot insert into telemetry_events"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events WHERE sessionId = 'direct'")" = 1 ] \
  || fail "the direct row is not readable"
echo "ok: ingest user writes telemetry directly"

# ── buffer drop refuses while something still writes the buffer ──────────────
# The analytics app before the merge writes the buffer as telemetry_ingest with
# async inserts and does not wait (wait_for_async_insert=0). Until 10 minutes
# have passed since the last such insert (system.query_log), V010 refuses even
# when the buffer is empty.
ch_query "GRANT INSERT ON analytics.telemetry_events_buffer TO telemetry_ingest" || fail "legacy buffer grant"
docker exec "$CH_NAME" clickhouse-client --user telemetry_ingest --password "$CH_INGEST_PASSWORD" \
  --query "INSERT INTO analytics.telemetry_events_buffer (event, sessionId) SETTINGS async_insert=1, wait_for_async_insert=0 VALUES ('PageView', 'recent')" \
  || fail "telemetry_ingest buffer insert"
for _ in $(seq 1 20); do
  [ "$(ch_query "SELECT count() FROM analytics.telemetry_events_buffer WHERE sessionId = 'recent'")" = 1 ] && break
  sleep 0.5
done
ch_query "OPTIMIZE TABLE analytics.telemetry_events_buffer" || fail "buffer flush"
[ "$(ch_query "SELECT value FROM system.metrics WHERE metric = 'StorageBufferRows'")" = 0 ] || fail "the buffer still holds rows after OPTIMIZE"
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" != 0 ] || fail "apply dropped a buffer that was written in the last 10 minutes: $out"
echo "$out" | grep -q 'telemetry_events_buffer received' || fail "refusal does not report the recent inserts: $out"
[ "$(ch_query "EXISTS TABLE analytics.telemetry_events_buffer")" = 1 ] || fail "buffer was dropped despite the refusal"
echo "ok: buffer drop refuses while the buffer was written in the last 10 minutes"

# Stand-in for waiting out the 10 minutes: empty the query log.
quiet_window() {
  ch_query "SYSTEM FLUSH LOGS" && ch_query "TRUNCATE TABLE system.query_log"
}

# ── buffer drop refuses while rows are pending ───────────────────────────────
# A long flush window keeps the row in the buffer.
ch_query "INSERT INTO analytics.telemetry_events_buffer (event, sessionId) VALUES ('PageView', 'pending')" \
  || fail "buffer insert"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events_buffer WHERE sessionId = 'pending'")" -ge 1 ] || fail "buffer read"
quiet_window || fail "quiet window"
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" != 0 ] || fail "apply dropped a buffer holding rows: $out"
echo "$out" | grep -q 'telemetry_events_buffer has .* unflushed rows' || fail "refusal does not report the unflushed rows: $out"
[ "$(ch_query "EXISTS TABLE analytics.telemetry_events_buffer")" = 1 ] || fail "buffer was dropped despite the refusal"

ch_query "OPTIMIZE TABLE analytics.telemetry_events_buffer" || fail "buffer flush"
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply after the flush exited $rc: $out"
[ "$(ch_query "EXISTS TABLE analytics.telemetry_events_buffer")" = 0 ] || fail "buffer still exists after V010"
for sid in pending recent; do
  [ "$(ch_query "SELECT count() FROM analytics.telemetry_events WHERE sessionId = '$sid'")" = 1 ] \
    || fail "the flushed $sid row did not reach telemetry_events"
done
echo "ok: buffer drop refuses while rows are pending"
echo "inserts ok"
