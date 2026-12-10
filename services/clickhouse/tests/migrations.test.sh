#!/usr/bin/env bash
# Versioned migrations and the owner-triggered runner: migrate.sh status|apply|adopt.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(dirname "$dir")"
# shellcheck source=lib.sh
source "$dir/lib.sh"

fail() { echo "FAIL: $*"; exit 1; }
trap ch_down EXIT

rows() { ch_query "SELECT count() FROM $1"; }
exists() { [ "$(ch_query "EXISTS TABLE analytics.$1")" = 1 ]; }
recorded() { ch_query "SELECT arrayStringConcat(groupArray(version), ' ') FROM (SELECT DISTINCT version FROM analytics.schema_migrations ORDER BY version)"; }
as_user() { docker exec "$CH_NAME" clickhouse-client --user "$1" --password "$2" --query "$3"; }

ch_up || fail "container did not start"

# ── apply --to ───────────────────────────────────────────────────────────────
# A bad or unknown target exits 1 before anything changes (not even the
# analytics database or schema_migrations is created).
for args in "--to V099" "--to V07" "--to v007" "--to 7" "--to" "--to V007 extra" "--bogus"; do
  # shellcheck disable=SC2086
  out="$(docker exec "$CH_NAME" /opt/clickhouse-migrations/migrate.sh apply $args 2>&1)"; rc=$?
  [ "$rc" = 1 ] || fail "apply $args exited $rc, want 1: $out"
  echo "$out" | grep -q '^applying ' && fail "apply $args applied something: $out"
done
out="$(ch_migrate apply --to "" 2>&1)"; rc=$?
[ "$rc" = 1 ] || fail "apply --to '' exited $rc, want 1: $out"
[ "$(ch_query "EXISTS DATABASE analytics")" = 0 ] || fail "a refused --to created the analytics database"
echo "ok: apply --to refuses a bad or unknown version"

# Migration files run with a raised receive_timeout (an index build on a big
# table outlasts the 300 s default): a wrapper client logs its arguments.
docker exec "$CH_NAME" sh -c 'mkdir -p /tmp/log && printf "#!/bin/sh\necho \"\$*\" >> /tmp/log/args\nexec /usr/bin/clickhouse-client \"\$@\"\n" > /tmp/log/clickhouse-client && chmod +x /tmp/log/clickhouse-client'
out="$(ch_migrate -e PATH=/tmp/log:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin apply --to V007 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply --to V007 exited $rc: $out"
[ "$(recorded)" = "V001 V002 V003 V004 V005 V006 V007" ] || fail "apply --to V007 recorded: $(recorded)"
echo "$out" | grep -q '^still pending V008 ' || fail "apply --to V007 does not list V008 as still pending: $out"
echo "$out" | grep -q '^still pending V010 ' || fail "apply --to V007 does not list V010 as still pending: $out"
echo "$out" | grep -q 'users and grants ensured' || fail "apply --to skipped users and grants: $out"
# grants.sql plus V001..V007, each with the raised timeout.
n="$(docker exec "$CH_NAME" grep -c -- '--receive_timeout 3600' /tmp/log/args)"
[ "$n" = 8 ] || fail "$n clickhouse-client calls ran with --receive_timeout 3600, want 8 (grants.sql + 7 files): $(docker exec "$CH_NAME" cat /tmp/log/args)"
ch_migrate status >/dev/null 2>&1; rc=$?
[ "$rc" = 2 ] || fail "status after apply --to V007 exited $rc, want 2"
echo "ok: apply --to V007 applies V001..V007 only"

for target in V007 V003; do
  out="$(ch_migrate apply --to "$target" 2>&1)"; rc=$?
  [ "$rc" = 0 ] || fail "apply --to $target (already applied) exited $rc: $out"
  echo "$out" | grep -q '^nothing to apply' || fail "apply --to $target (already applied) did not say nothing to apply: $out"
  echo "$out" | grep -q '^applying ' && fail "apply --to $target (already applied) applied something: $out"
done
[ "$(recorded)" = "V001 V002 V003 V004 V005 V006 V007" ] || fail "an already-applied --to changed the records: $(recorded)"
echo "ok: apply --to an applied version has nothing to apply"

# ── apply the rest ───────────────────────────────────────────────────────────
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply after --to V007 exited $rc: $out"
echo "$out" | grep -q 'still pending' && fail "a full apply left files pending: $out"
ch_migrate status >/dev/null 2>&1; rc=$?
[ "$rc" = 0 ] || fail "status after apply exited $rc"
[ "$(rows analytics.schema_migrations)" = 11 ] || fail "schema_migrations has $(rows analytics.schema_migrations) rows, want 11"
[ "$(recorded)" = "V001 V002 V003 V004 V005 V006 V007 V008 V009 V010 V011" ] || fail "recorded versions: $(recorded)"
for t in telemetry_events form_submissions raw_ingest; do
  exists "$t" || fail "analytics.$t missing after apply"
done
as_user telemetry_ingest "$CH_INGEST_PASSWORD" \
  "INSERT INTO analytics.system_integrity (service, status, latency_ms) VALUES ('test', 'ok', 1)" \
  || fail "telemetry_ingest cannot insert into analytics.system_integrity"
# V011: the reaction log exists with the planned columns; ingest can write it but not read it.
[ "$(ch_query "SELECT arrayStringConcat(groupArray(name || ' ' || type), ', ') FROM (SELECT name, type FROM system.columns WHERE database = 'analytics' AND table = 'visitor_reactions_log' ORDER BY position)")" = "at DateTime64(3), trajectory_id String, visitor_hash String, emoji String, action LowCardinality(String), meaning String, tone LowCardinality(String), score Nullable(Float32)" ] \
  || fail "analytics.visitor_reactions_log columns are not the planned ones"
ch_query "SELECT engine_full FROM system.tables WHERE database = 'analytics' AND name = 'visitor_reactions_log'" | grep -q 'TTL toDateTime(at) + toIntervalDay(90)' \
  || fail "analytics.visitor_reactions_log has no 90-day TTL: $(ch_query "SELECT engine_full FROM system.tables WHERE database = 'analytics' AND name = 'visitor_reactions_log'")"
as_user telemetry_ingest "$CH_INGEST_PASSWORD" \
  "INSERT INTO analytics.visitor_reactions_log (trajectory_id, visitor_hash, emoji, action, meaning, tone, score) VALUES ('t1', '0123456789abcdef', '', 'confirm', 'ok', 'positive', NULL)" \
  || fail "telemetry_ingest cannot insert into analytics.visitor_reactions_log"
as_user telemetry_ingest "$CH_INGEST_PASSWORD" "SELECT count() FROM analytics.visitor_reactions_log" >/dev/null 2>&1 \
  && fail "telemetry_ingest can read analytics.visitor_reactions_log"
[ "$(ch_query "SELECT count() FROM analytics.visitor_reactions_log")" = 1 ] || fail "the reaction row is missing"
echo "ok: apply after --to"

# The committed column baseline equals a fresh generation.
fresh="$(ch_query "SELECT table, name, type FROM system.columns WHERE database = 'analytics' AND table NOT IN ('schema_migrations', 'content', 'visitor_reactions_log') ORDER BY table, position FORMAT TSV")"
# V010 drops telemetry_events_buffer, which the baseline (V001) still creates.
# content (V009) and visitor_reactions_log (V011) are newer than the baseline.
baseline="$(grep -v '^telemetry_events_buffer	' "$root/migrations/baseline-columns.tsv")"
if [ "$fresh" != "$baseline" ]; then
  diff <(echo "$fresh") <(echo "$baseline")
  fail "migrations/baseline-columns.tsv differs from a fresh apply"
fi
echo "ok: baseline-columns.tsv is current"

# The rewritten AggregatingMergeTree rollups keep their counts through merges.
for s in a b; do
  ch_query "INSERT INTO analytics.telemetry_events (event, sessionId, data) VALUES ('PerformanceMetric', '$s', map('metric_name', 'LCP', 'value', '900', 'rating', 'good'))"
  ch_query "INSERT INTO analytics.easter_egg_completions (sessionId, egg_id, egg_name, trigger_type) VALUES ('$s', 'e1', 'Konami', 'konami')"
done
ch_query "OPTIMIZE TABLE analytics.daily_performance_vitals FINAL"
ch_query "OPTIMIZE TABLE analytics.daily_egg_summary FINAL"
got="$(ch_query "SELECT count(), sum(total_samples), sum(good_samples) FROM analytics.daily_performance_vitals FORMAT TSV")"
[ "$got" = "$(printf '1\t2\t2')" ] || fail "daily_performance_vitals after merge: $got"
got="$(ch_query "SELECT count(), sum(completions) FROM analytics.daily_egg_summary FORMAT TSV")"
[ "$got" = "$(printf '1\t2')" ] || fail "daily_egg_summary after merge: $got"
echo "ok: rollups keep counts through merges"

ch_check_ingest_rollups || fail "ingest does not reach the rollups on a fresh volume"
[ "$(ch_query "SELECT count() FROM system.tables WHERE database = 'analytics' AND engine = 'MaterializedView' AND create_table_query NOT LIKE '%SQL SECURITY DEFINER%'")" = 0 ] \
  || fail "views without SQL SECURITY DEFINER: $(ch_query "SELECT groupArray(name) FROM system.tables WHERE database = 'analytics' AND engine = 'MaterializedView' AND create_table_query NOT LIKE '%SQL SECURITY DEFINER%'")"
echo "ok: ingest reaches every rollup through definer-rights views"

# ── lost connection ──────────────────────────────────────────────────────────
# A wrong password or an unreachable server is an error (exit 1), never
# "everything pending" (exit 2), for status, apply and adopt alike.
for cmd in status apply adopt; do
  for env in CLICKHOUSE_PASSWORD=wrong-admin-pass CLICKHOUSE_HOST=unreachable.invalid; do
    out="$(ch_migrate -e "$env" "$cmd" 2>&1)"; rc=$?
    [ "$rc" = 1 ] || fail "$cmd with $env exited $rc, want 1: $out"
    echo "$out" | grep -qE '^(pending|applied|adopted) ' && fail "$cmd with $env reported migrations: $out"
  done
done
# A query that fails after the connection check (the server drops mid-run)
# is an error too: a fake client passes SELECT 1 and fails everything else.
docker exec "$CH_NAME" sh -c 'mkdir -p /tmp/fake && printf "#!/bin/sh\ncase \"\$*\" in *\"SELECT 1\"*) exec /usr/bin/clickhouse-client \"\$@\";; esac\nexit 210\n" > /tmp/fake/clickhouse-client && chmod +x /tmp/fake/clickhouse-client'
for cmd in status apply adopt; do
  out="$(ch_migrate -e PATH=/tmp/fake:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin "$cmd" 2>&1)"; rc=$?
  [ "$rc" = 1 ] || fail "$cmd with failing queries exited $rc, want 1: $out"
  echo "$out" | grep -qE '^(pending|applied|adopted) ' && fail "$cmd with failing queries reported migrations: $out"
done
[ "$(rows analytics.schema_migrations)" = 11 ] || fail "a failed connection changed schema_migrations"
echo "ok: lost connection exits 1"

# ── apply twice ──────────────────────────────────────────────────────────────
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "second apply exited $rc: $out"
echo "$out" | grep -q '^applied V' && fail "second apply applied something: $out"
[ "$(rows analytics.schema_migrations)" = 11 ] || fail "second apply changed schema_migrations"
echo "ok: apply twice"

# ── badly named migration files ──────────────────────────────────────────────
# A .sql file the runner would not pick up (or two files with one version) is
# an error for status and apply, never a silent skip.
mdir=/opt/clickhouse-migrations/migrations
for bad in V11__short.sql V011_one_underscore.sql v011__lower.sql V011__Upper_Case.sql 011__no_prefix.sql V011__dash-name.sql V001__duplicate_version.sql; do
  docker exec "$CH_NAME" sh -c "echo 'SELECT 1;' > $mdir/$bad"
  out="$(ch_migrate status 2>&1)"; rc=$?
  [ "$rc" = 1 ] || fail "status with $bad exited $rc, want 1: $out"
  echo "$out" | grep -qF "$bad" || fail "status does not name $bad: $out"
  out="$(ch_migrate apply 2>&1)"; rc=$?
  [ "$rc" = 1 ] || fail "apply with $bad exited $rc, want 1: $out"
  echo "$out" | grep -qF "$bad" || fail "apply does not name $bad: $out"
  echo "$out" | grep -q '^applying ' && fail "apply with $bad applied something: $out"
  docker exec "$CH_NAME" rm -f "$mdir/$bad"
done
[ "$(rows analytics.schema_migrations)" = 11 ] || fail "a badly named file changed schema_migrations"
ch_migrate status >/dev/null 2>&1 || fail "status after removing the bad files is not 0"
echo "ok: badly named migration files fail loudly"

# ── rotation ─────────────────────────────────────────────────────────────────
out="$(ch_migrate -e CLICKHOUSE_INGEST_PASSWORD=rotated-ingest-pass apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply with a rotated password exited $rc: $out"
as_user telemetry_ingest rotated-ingest-pass "SELECT 1" >/dev/null 2>&1 \
  || fail "rotated ingest password does not authenticate"
as_user telemetry_ingest "$CH_INGEST_PASSWORD" "SELECT 1" >/dev/null 2>&1 \
  && fail "old ingest password still authenticates"
echo "$out" | grep -q 'rotated-ingest-pass' && fail "apply printed the password"
echo "ok: rotation"

# ── checksum mismatch ────────────────────────────────────────────────────────
docker exec "$CH_NAME" sh -c 'echo "-- edited after apply" >> /opt/clickhouse-migrations/migrations/V001__analytics_schema.sql'
out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 1 ] || fail "apply after an edit exited $rc, want 1: $out"
out="$(ch_migrate status 2>&1)"; rc=$?
[ "$rc" = 2 ] || fail "status after an edit exited $rc, want 2: $out"
echo "$out" | grep -q 'V001' || fail "status does not name V001: $out"
echo "ok: checksum mismatch"

# ── adopt a v01-v04 volume ───────────────────────────────────────────────────
ch_down
ch_up || fail "container did not start (v01-v04)"
ch_query_file "$dir/fixtures/v01-v04.sql" || fail "fixture v01-v04.sql did not load"
ch_query "INSERT INTO analytics.telemetry_events (event, sessionId) VALUES ('PageView', 'adopt-row')"

out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 1 ] || fail "apply on an unadopted volume exited $rc, want 1: $out"
echo "$out" | grep -q 'adopt' || fail "apply refusal does not point to adopt: $out"
[ "$(rows analytics.schema_migrations)" = 0 ] || fail "refused apply recorded something"

out="$(ch_migrate adopt 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "adopt exited $rc: $out"
[ "$(recorded)" = "V001 V002 V003" ] || fail "adopt recorded '$(recorded)', want V001 V002 V003: $out"
echo "$out" | grep -q 'legacy shape kept: daily_performance_vitals' \
  || fail "adopt did not report the legacy daily_performance_vitals: $out"
ch_migrate status >/dev/null 2>&1; rc=$?
[ "$rc" = 2 ] || fail "status with V004..V011 pending exited $rc, want 2"

out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply after adopt exited $rc: $out"
for t in form_submissions easter_egg_completions daily_egg_summary raw_ingest; do
  exists "$t" || fail "analytics.$t missing after adopt + apply"
done
[ "$(recorded)" = "V001 V002 V003 V004 V005 V006 V007 V008 V009 V010 V011" ] || fail "after apply: $(recorded)"
[ "$(ch_query "SELECT count() FROM analytics.telemetry_events WHERE sessionId = 'adopt-row'")" = 1 ] \
  || fail "the row inserted before adopt is gone"
as_user telemetry_ingest "$CH_INGEST_PASSWORD" "INSERT INTO analytics.raw_ingest (event_type, raw_payload) VALUES ('test', '{}')" \
  || fail "telemetry_ingest cannot insert into raw_ingest after apply"
echo "ok: adopt a v01-v04 volume"

# ── adopt stops on a different shape ─────────────────────────────────────────
ch_down
ch_up || fail "container did not start (different shape)"
ch_query "CREATE DATABASE IF NOT EXISTS analytics"
ch_query "CREATE TABLE analytics.form_submissions (
  timestamp DateTime('UTC') DEFAULT now(), sessionId String, url String, ip_address IPv4,
  userAgent String, device_type LowCardinality(String), os LowCardinality(String),
  browser LowCardinality(String), country LowCardinality(String), city String,
  latitude Float32, longitude Float32, form_type LowCardinality(String),
  source LowCardinality(String), intent LowCardinality(String) DEFAULT '',
  sentiment LowCardinality(String) DEFAULT '', summary String DEFAULT '',
  tags Nullable(String)
) ENGINE = MergeTree ORDER BY (form_type, source, timestamp)"
out="$(ch_migrate adopt 2>&1)"; rc=$?
[ "$rc" != 0 ] || fail "adopt accepted a different shape: $out"
echo "$out" | grep -q 'form_submissions tags' || fail "adopt report does not name 'form_submissions tags': $out"
[ "$(rows analytics.schema_migrations)" = 0 ] || fail "adopt recorded something despite the mismatch"
echo "ok: adopt stops on a different shape"

echo "migrations ok"
