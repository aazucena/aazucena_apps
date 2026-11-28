#!/usr/bin/env bash
# Async inserts replace the Buffer table: ingest writes telemetry_events
# directly, and V010 drops the buffer only once it holds no rows.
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

# ── buffer drop refuses while rows are pending ───────────────────────────────
# A long flush window keeps the row in the buffer.
ch_query "INSERT INTO analytics.telemetry_events_buffer (event, sessionId) VALUES ('PageView', 'pending')" \
  || fail "buffer insert"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events_buffer WHERE sessionId = 'pending'")" -ge 1 ] || fail "buffer read"
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" != 0 ] || fail "apply dropped a buffer holding rows: $out"
echo "$out" | grep -q 'telemetry_events_buffer' || fail "refusal does not name the buffer: $out"
[ "$(ch_query "EXISTS TABLE analytics.telemetry_events_buffer")" = 1 ] || fail "buffer was dropped despite the refusal"

ch_query "OPTIMIZE TABLE analytics.telemetry_events_buffer" || fail "buffer flush"
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply after the flush exited $rc: $out"
[ "$(ch_query "EXISTS TABLE analytics.telemetry_events_buffer")" = 0 ] || fail "buffer still exists after V010"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events WHERE sessionId = 'pending'")" = 1 ] \
  || fail "the flushed row did not reach telemetry_events"
echo "ok: buffer drop refuses while rows are pending"
echo "inserts ok"
