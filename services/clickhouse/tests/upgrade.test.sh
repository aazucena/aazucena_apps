#!/usr/bin/env bash
# Production's path: a volume made on 24.12 by the legacy init scripts
# (fixtures/legacy-init holds scripts/01..07 as they were at commit 5628670b),
# then the pinned image started on the same volume, then adopt + apply.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$dir")"
# shellcheck source=lib.sh
source "$dir/lib.sh"

LEGACY_IMAGE=clickhouse/clickhouse-server:24.12-alpine

fail() { echo "FAIL: $*"; exit 1; }
trap ch_down EXIT

tables() { ch_query "SELECT name, engine FROM system.tables WHERE database = 'analytics' AND name NOT IN ('schema_migrations', 'content') ORDER BY name FORMAT TSV"; }
counts() {
  local t
  # Not the Buffer table: it mirrors telemetry_events and V010 drops it.
  # Nor content: V009 adds it after the legacy volume was made.
  for t in $(ch_query "SELECT name FROM system.tables WHERE database = 'analytics' AND engine NOT IN ('MaterializedView', 'Buffer') AND name NOT IN ('schema_migrations', 'content') ORDER BY name"); do
    printf '%s\t%s\n' "$t" "$(ch_query "SELECT count() FROM analytics.$t")"
  done
}
insert_rows() {
  ch_query "INSERT INTO analytics.telemetry_events (event, sessionId, data) VALUES ('PageView', '$1', map()), ('PerformanceMetric', '$1', map('metric_name', 'LCP', 'value', '1200', 'rating', 'good'))"
  ch_query "INSERT INTO analytics.ai_intelligence (trace_id, agent_name, model, input_tokens, output_tokens, cost_usd, savings_usd, latency_ms, form_type, sessionId) VALUES ('t', 'rin', 'claude', 10, 20, 0.1, 0, 300, 'chat', '$1')"
  ch_query "INSERT INTO analytics.music_playback (track_id, track_title, artist_name, genre, completion_pct, is_download, sessionId) VALUES ('tr', 'song', 'me', 'lofi', 80, 0, '$1')"
  ch_query "INSERT INTO analytics.form_submissions (sessionId, form_type, source, tags) VALUES ('$1', 'contact_direct', 'direct_form', ['a'])"
  ch_query "INSERT INTO analytics.easter_egg_completions (sessionId, egg_id, egg_name, trigger_type) VALUES ('$1', 'e1', 'Konami', 'konami')"
  ch_query "INSERT INTO analytics.raw_ingest (event_type, raw_payload) VALUES ('telemetry_event', '{}')"
}

# ── 24.12 with the legacy init scripts ───────────────────────────────────────
ch_volume || fail "volume"
ch_start "$LEGACY_IMAGE" "$dir/fixtures/legacy-init" || fail "24.12 did not start"
case "$(ch_query "SELECT version()")" in 24.12.*) ;; *) fail "legacy container is not 24.12" ;; esac
[ "$(ch_query "SELECT count() FROM system.tables WHERE database = 'analytics'")" = 27 ] \
  || fail "legacy init made $(ch_query "SELECT count() FROM system.tables WHERE database = 'analytics'") analytics tables, want 27"
insert_rows before

# The legacy shapes adopt tolerates are exactly what 24.12 made.
legacy_tables="$(cut -f1 "$root/migrations/legacy-columns.tsv" | sort -u | sed "s/.*/'&'/" | paste -sd, -)"
got="$(ch_query "SELECT table, name, type FROM system.columns WHERE database = 'analytics' AND table IN ($legacy_tables) ORDER BY table, position FORMAT TSV")"
if [ "$got" != "$(cat "$root/migrations/legacy-columns.tsv")" ]; then
  diff <(echo "$got") "$root/migrations/legacy-columns.tsv"
  fail "migrations/legacy-columns.tsv differs from the 24.12 legacy volume"
fi

before_tables="$(tables)"
before_counts="$(counts)"
ch_stop

# ── the pinned image on the same volume ──────────────────────────────────────
pinned="$(sed -n 's/^FROM clickhouse\/clickhouse-server:\([0-9.]*\).*$/\1/p' "$root/Dockerfile")"
ch_build || fail "build"
ch_start "$CH_IMAGE" || fail "pinned image did not start on the legacy volume"
[ "$(ch_query "SELECT version()")" = "$pinned" ] || fail "upgraded server is $(ch_query "SELECT version()"), want $pinned"
[ "$(tables)" = "$before_tables" ] || { diff <(echo "$before_tables") <(tables); fail "tables changed across the upgrade"; }
[ "$(counts)" = "$before_counts" ] || { diff <(echo "$before_counts") <(counts); fail "row counts changed across the upgrade"; }
echo "ok: every analytics table attached on $pinned with its rows"

# Writes still work, including materialized views into the legacy rollups,
# and the users made by the old 03 script still authenticate.
insert_rows after
docker exec "$CH_NAME" clickhouse-client --user telemetry_ingest --password "$CH_INGEST_PASSWORD" \
  --query "INSERT INTO analytics.system_integrity (service, status, latency_ms) VALUES ('upgrade', 'ok', 1)" \
  || fail "legacy telemetry_ingest cannot write after the upgrade"
ch_query "OPTIMIZE TABLE analytics.daily_performance_vitals FINAL" || fail "legacy rollup does not merge on $pinned"
echo "ok: writes and merges work on the upgraded volume"

# ── adopt + apply ────────────────────────────────────────────────────────────
out="$(ch_migrate adopt 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "adopt on the upgraded volume exited $rc: $out"
for t in daily_performance_vitals daily_egg_summary; do
  echo "$out" | grep -q "legacy shape kept: $t" || fail "adopt did not report legacy $t: $out"
done
[ "$(ch_query "SELECT count(DISTINCT version) FROM analytics.schema_migrations")" = 5 ] || fail "adopt did not record the 5 baseline files: $out"
after_adopt_counts="$(counts)"
# Rows written on 24.12 may still sit in the buffer; V010 waits for a flush.
ch_query "OPTIMIZE TABLE analytics.telemetry_events_buffer" || fail "buffer flush"
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply on the upgraded volume exited $rc: $out"
ch_migrate status >/dev/null 2>&1; rc=$?
[ "$rc" = 0 ] || fail "status after adopt + apply exited $rc"
[ "$(counts)" = "$after_adopt_counts" ] || fail "apply changed row counts"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events WHERE sessionId = 'before'")" = 2 ] \
  || fail "rows written on 24.12 are gone"

# Ingest writes telemetry_events directly; apply dropped the buffer (V010) and
# re-applied grants.sql, which carries the INSERT grant 26.x needs.
docker exec "$CH_NAME" clickhouse-client --user telemetry_ingest --password "$CH_INGEST_PASSWORD" \
  --query "INSERT INTO analytics.telemetry_events (event, sessionId) SETTINGS async_insert=1, wait_for_async_insert=1 VALUES ('PageView', 'ingest')" \
  || fail "telemetry_ingest cannot write telemetry_events after apply"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events WHERE sessionId = 'ingest'")" = 1 ] \
  || fail "the ingested row is missing from telemetry_events"
echo "ok: adopt + apply on the upgraded volume"

[ "$(ch_query "SELECT count() FROM system.tables WHERE database = 'analytics' AND engine = 'MaterializedView' AND create_table_query NOT LIKE '%SQL SECURITY DEFINER%'")" = 0 ] \
  || fail "legacy views still lack SQL SECURITY DEFINER after apply"
ch_query_file "$root/migrations/V006__mv_sql_security_definer.sql" || fail "V006 is not safe to re-run"
ch_check_ingest_rollups || fail "ingest does not reach the rollups on the upgraded volume"
echo "ok: ingest reaches every rollup on the upgraded volume"
echo "upgrade ok"
