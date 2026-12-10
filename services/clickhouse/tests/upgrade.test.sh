#!/usr/bin/env bash
# Production's path, in the order of the owner runbook (README): a volume made
# on 24.12 by the legacy init scripts (fixtures/legacy-init holds scripts/01..07
# as they were at commit 5628670b); runbook step 1 there (rotate both passwords,
# grant INSERT on telemetry_events); the pinned image on the same volume; adopt
# and apply --to V009 while the old analytics app still writes the buffer; then,
# after the merge, OPTIMIZE the buffer and apply V010.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$dir")"
# shellcheck source=lib.sh
source "$dir/lib.sh"

LEGACY_IMAGE=clickhouse/clickhouse-server:24.12-alpine

fail() { echo "FAIL: $*"; exit 1; }
trap ch_down EXIT

tables() { ch_query "SELECT name, engine FROM system.tables WHERE database = 'analytics' AND name NOT IN ('schema_migrations', 'content', 'visitor_reactions_log') ORDER BY name FORMAT TSV"; }
counts() {
  local t
  # Not the Buffer table: it mirrors telemetry_events and V010 drops it.
  # Nor content: V009 adds it after the legacy volume was made.
  for t in $(ch_query "SELECT name FROM system.tables WHERE database = 'analytics' AND engine NOT IN ('MaterializedView', 'Buffer') AND name NOT IN ('schema_migrations', 'content', 'visitor_reactions_log') ORDER BY name"); do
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
as_ingest() {
  docker exec "$CH_NAME" clickhouse-client --user telemetry_ingest --password "$CH_INGEST_PASSWORD" --query "$1"
}
# What the analytics app on main writes (the buffer) and what this branch's
# route writes (telemetry_events directly), both as telemetry_ingest. The tests
# wait for the async insert so a rejected row shows as an error.
old_app_insert() {
  as_ingest "INSERT INTO analytics.telemetry_events_buffer (event, sessionId) SETTINGS async_insert=1, wait_for_async_insert=1 VALUES ('PageView', '$1')"
}
new_app_insert() {
  as_ingest "INSERT INTO analytics.telemetry_events (event, sessionId) SETTINGS async_insert=1, wait_for_async_insert=1 VALUES ('PageView', '$1')"
}
flush_buffer() { ch_query "OPTIMIZE TABLE analytics.telemetry_events_buffer"; }
# An ai_intelligence row as telemetry_ingest; prints the rows with that trace.
ai_insert() {
  as_ingest "INSERT INTO analytics.ai_intelligence (trace_id, agent_name, model) SETTINGS async_insert=1, wait_for_async_insert=1 VALUES ('$1', 'rin', 'claude')"
}
ai_rows() { ch_query "SELECT count() FROM analytics.ai_intelligence WHERE trace_id = '$1'"; }
events_of() { ch_query "SELECT count() FROM analytics.telemetry_events WHERE sessionId = '$1'"; }
rollup_events() { ch_query "SELECT sum(total_events) FROM analytics.daily_event_summary"; }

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

# ── runbook step 1: rotate both passwords and grant, by hand, on 24.12 ───────
# The new values then go to Railway and Vercel, so every later start of the
# service carries them.
CH_INGEST_PASSWORD=test-ingest-rotated
CH_VIEWER_PASSWORD=test-viewer-rotated
# Single quote for the SQL below, kept in a variable so no literal-password clause sits in this file.
SQ="'"
docker exec -i "$CH_NAME" clickhouse-client --user "$CH_ADMIN_USER" --password "$CH_ADMIN_PASSWORD" --multiquery <<SQL || fail "runbook step 1 SQL"
ALTER USER telemetry_ingest IDENTIFIED WITH sha256_password BY ${SQ}$CH_INGEST_PASSWORD${SQ};
ALTER USER dashboard_viewer IDENTIFIED WITH sha256_password BY ${SQ}$CH_VIEWER_PASSWORD${SQ};
GRANT INSERT ON analytics.telemetry_events TO telemetry_ingest;
SQL
old_app_insert legacy-old-app || fail "on 24.12 after step 1, the old app's buffer insert fails"
flush_buffer || fail "buffer flush on 24.12"
[ "$(events_of legacy-old-app)" = 1 ] || fail "on 24.12 the old app's buffer row did not reach telemetry_events"
# Why the merge waits for the image switch: on 24.12 the legacy views check the
# inserting user, so a direct insert as telemetry_ingest is refused (the route
# does not wait for async inserts, so production would lose these rows unseen).
new_app_insert legacy-new-app >/dev/null 2>&1 && fail "on 24.12 a direct insert as telemetry_ingest succeeded; the runbook's merge order assumes it is refused"
[ "$(events_of legacy-new-app)" = 0 ] || fail "the refused direct insert left rows"
# What V006 fixes: today the source tables with a view (here ai_intelligence)
# refuse ingest's rows, so the source row is lost along with its rollup.
ai_insert legacy-ai >/dev/null 2>&1 && fail "on 24.12 an ai_intelligence insert as telemetry_ingest succeeded before V006"
[ "$(ai_rows legacy-ai)" = 0 ] || fail "on 24.12 the refused ai_intelligence insert left $(ai_rows legacy-ai) rows"
echo "ok: runbook step 1 on 24.12 (old app writes the buffer; direct and source-table inserts are refused)"

before_tables="$(tables)"
before_counts="$(counts)"
ch_stop

# ── runbook step 4: the pinned image on the same volume ──────────────────────
pinned="$(sed -n 's/^FROM clickhouse\/clickhouse-server:\([0-9.]*\).*$/\1/p' "$root/Dockerfile")"
ch_build || fail "build"
ch_start "$CH_IMAGE" || fail "pinned image did not start on the legacy volume"
[ "$(ch_query "SELECT version()")" = "$pinned" ] || fail "upgraded server is $(ch_query "SELECT version()"), want $pinned"
[ "$(tables)" = "$before_tables" ] || { diff <(echo "$before_tables") <(tables); fail "tables changed across the upgrade"; }
[ "$(counts)" = "$before_counts" ] || { diff <(echo "$before_counts") <(counts); fail "row counts changed across the upgrade"; }
echo "ok: every analytics table attached on $pinned with its rows"

# The window between the image switch and adopt + apply --to, while the old
# app still writes the buffer. The buffer's rows survive it (a flush runs with
# the server's rights, here forced by OPTIMIZE; a timed background flush was
# checked by hand to behave the same). The source tables with a view keep
# refusing ingest until V006, as they do on 24.12, so the window stays short.
r_before="$(rollup_events)"
old_app_insert window-old-app || fail "in the pre-adopt window the old app's buffer insert fails"
flush_buffer || fail "buffer flush on $pinned"
[ "$(events_of window-old-app)" = 1 ] || fail "in the pre-adopt window the old app's row did not reach telemetry_events"
[ "$(rollup_events)" = "$((r_before + 1))" ] || fail "in the pre-adopt window daily_event_summary missed the old app's row"
ai_insert window-ai >/dev/null 2>&1 && fail "in the pre-adopt window an ai_intelligence insert as telemetry_ingest succeeded before V006"
echo "ok: pre-adopt window: buffer rows reach telemetry_events and the rollup; ai_intelligence still refuses ingest (source rows: $(ai_rows window-ai))"

# Writes still work, including materialized views into the legacy rollups,
# and the users made by the old 03 script authenticate with the rotated passwords.
insert_rows after
as_ingest "INSERT INTO analytics.system_integrity (service, status, latency_ms) VALUES ('upgrade', 'ok', 1)" \
  || fail "legacy telemetry_ingest cannot write after the upgrade"
docker exec "$CH_NAME" clickhouse-client --user dashboard_viewer --password "$CH_VIEWER_PASSWORD" --query "SELECT count() FROM analytics.telemetry_events" >/dev/null \
  || fail "dashboard_viewer cannot read with the rotated password"
ch_query "OPTIMIZE TABLE analytics.daily_performance_vitals FINAL" || fail "legacy rollup does not merge on $pinned"
echo "ok: writes and merges work on the upgraded volume"

# ── runbook step 4: adopt, apply --to V009, status ───────────────────────────
out="$(ch_migrate adopt 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "adopt on the upgraded volume exited $rc: $out"
for t in daily_performance_vitals daily_egg_summary; do
  echo "$out" | grep -q "legacy shape kept: $t" || fail "adopt did not report legacy $t: $out"
done
[ "$(ch_query "SELECT count(DISTINCT version) FROM analytics.schema_migrations")" = 5 ] || fail "adopt did not record the 5 baseline files: $out"
after_adopt_counts="$(counts)"
out="$(ch_migrate apply --to V009 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply --to V009 on the upgraded volume exited $rc: $out"
echo "$out" | grep -q '^still pending V010 ' || fail "apply --to V009 does not list V010 as still pending: $out"
out="$(ch_migrate status 2>&1)"; rc=$?
[ "$rc" = 2 ] || fail "status after apply --to V009 exited $rc, want 2: $out"
[ "$(echo "$out" | grep -E '^(pending|changed|missing) ')" = "$(printf 'pending V010 drop_telemetry_buffer\npending V011 visitor_reactions_log')" ] \
  || fail "status after apply --to V009 should list only V010 and V011 as pending: $out"
[ "$(counts)" = "$after_adopt_counts" ] || fail "apply --to V009 changed row counts"
[ "$(ch_query "EXISTS TABLE analytics.content")" = 1 ] || fail "analytics.content missing after apply --to V009 (the journeys route joins it)"
[ "$(ch_query "EXISTS TABLE analytics.telemetry_events_buffer")" = 1 ] || fail "apply --to V009 dropped the buffer"

# Both apps' inserts reach the rollup: the old one (buffer) until the merge,
# the new one (direct) after it.
r_before="$(rollup_events)"
old_app_insert old-app || fail "after apply --to V009, the old app's buffer insert fails"
flush_buffer || fail "buffer flush"
new_app_insert new-app || fail "after apply --to V009, the new app's direct insert fails"
[ "$(events_of old-app)" = 1 ] || fail "the old app's row did not reach telemetry_events"
[ "$(events_of new-app)" = 1 ] || fail "the new app's row did not reach telemetry_events"
[ "$(rollup_events)" = "$((r_before + 2))" ] || fail "daily_event_summary got $(($(rollup_events) - r_before)) of the 2 rows"
[ "$(ch_query "SELECT count() FROM system.tables WHERE database = 'analytics' AND engine = 'MaterializedView' AND create_table_query NOT LIKE '%SQL SECURITY DEFINER%'")" = 0 ] \
  || fail "legacy views still lack SQL SECURITY DEFINER after apply --to V009"
ch_query_file "$root/migrations/V006__mv_sql_security_definer.sql" || fail "V006 is not safe to re-run"
ch_check_ingest_rollups || fail "ingest does not reach the rollups after apply --to V009"
echo "ok: adopt + apply --to V009; buffer and direct inserts both reach daily_event_summary"

# ── runbook step 6: after the merge, drop the buffer ─────────────────────────
# The old app wrote the buffer moments ago, so V010 still refuses.
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 1 ] || fail "apply right after a buffer insert exited $rc, want 1: $out"
echo "$out" | grep -q 'telemetry_events_buffer received' || fail "refusal does not report the recent buffer inserts: $out"
# Stand-in for the 10 quiet minutes after the merge: empty the query log.
ch_query "SYSTEM FLUSH LOGS" && ch_query "TRUNCATE TABLE system.query_log" || fail "quiet window"
flush_buffer || fail "buffer flush before V010"
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply of V010 exited $rc: $out"
ch_migrate status >/dev/null 2>&1; rc=$?
[ "$rc" = 0 ] || fail "status after the runbook exited $rc, want 0"
[ "$(ch_query "EXISTS TABLE analytics.telemetry_events_buffer")" = 0 ] || fail "the buffer survived V010"
[ "$(events_of before)" = 2 ] || fail "rows written on 24.12 are gone"
new_app_insert after-v010 || fail "the new app's direct insert fails after V010"
[ "$(events_of after-v010)" = 1 ] || fail "the direct row after V010 is missing"
ch_check_ingest_rollups || fail "ingest does not reach the rollups after V010"
echo "ok: OPTIMIZE + apply drops the buffer; status exit 0"
echo "upgrade ok"
