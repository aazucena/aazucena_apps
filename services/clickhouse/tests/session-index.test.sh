#!/usr/bin/env bash
# V009 adds a bloom-filter skip index so a lookup by sessionId reads few granules.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$dir/lib.sh"

fail() { echo "FAIL: $*"; exit 1; }
trap ch_down EXIT

ch_up || fail "container did not start"

# Apply everything before V009 on a copy so the index stays pending.
docker exec "$CH_NAME" sh -c 'rm -rf /tmp/m && cp -r /opt/clickhouse-migrations /tmp/m && rm -f /tmp/m/migrations/V009__*.sql'
out="$(docker exec "$CH_NAME" env MIGRATIONS_DIR=/tmp/m/migrations /tmp/m/migrate.sh apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply up to V008 exited $rc: $out"

# The 4 KB url (compresses to nothing) makes granules hold about 2,500 rows, so
# 200,000 rows span about 80 granules and a percentage means something.
# 200,000 rows over 2,000 sessions of 100 rows. A session keeps one event and one
# day, as real sessions do, but sessions are spread across events and days.
ch_query "INSERT INTO analytics.telemetry_events (event, sessionId, timestamp, url)
  SELECT concat('e', toString(intDiv(number, 100) % 7)), concat('s-', toString(intDiv(number, 100))),
         toDateTime(toStartOfMonth(now())) + intDiv(number, 100) % 3600,
         repeat('x', 4000)
  FROM numbers(200000) SETTINGS max_insert_block_size = 20000, min_insert_block_size_rows = 20000, min_insert_block_size_bytes = 0" || fail "synthetic insert"
ch_query "OPTIMIZE TABLE analytics.telemetry_events FINAL" || fail "optimize"

q="SELECT count() FROM analytics.telemetry_events WHERE sessionId = 's-42'"
before="$(ch_query "$q")"
[ "$before" = 100 ] || fail "s-42 has $before rows before V009, want 100"
explain_before="$(ch_query "EXPLAIN indexes = 1 $q")"
echo "$explain_before" | grep -q 'idx_session' && fail "idx_session present before V009"

out="$(ch_migrate apply 2>&1)"; rc=$?
[ "$rc" = 0 ] || fail "apply of V009 exited $rc: $out"
[ "$(ch_query "SELECT count() FROM system.mutations WHERE database = 'analytics' AND table = 'telemetry_events' AND is_done = 0")" = 0 ] \
  || fail "a mutation is still running right after apply"
[ "$(ch_query "$q")" = "$before" ] || fail "count changed after V009"

explain="$(ch_query "EXPLAIN indexes = 1 $q")"
echo "$explain"
echo "$explain" | grep -q 'idx_session' || fail "EXPLAIN does not name idx_session"
# Granules read "selected/total". The total is the table's (first Granules line,
# Min-Max); the selected count is what is left after the Skip section.
total="$(echo "$explain" | awk '/Granules:/ && $2 ~ /\// {split($2, g, "/"); print g[2]; exit}')"
selected="$(echo "$explain" | awk '/idx_session/{f=1} f && /Granules:/{split($2, g, "/"); print g[1]; exit}')"
[ -n "$selected" ] && [ -n "$total" ] && [ "$total" -gt 0 ] || fail "cannot read granules from EXPLAIN"
[ $((selected * 10)) -lt "$total" ] || fail "idx_session selects $selected of $total granules, want under 10%"
echo "ok: idx_session selects $selected of $total granules"
echo "session-index ok"
