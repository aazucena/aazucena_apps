#!/usr/bin/env bash
# Dashboard totals read the daily summary table instead of raw telemetry_events.
# Runs the old (raw) and the new SQL on the same seeded data and compares them;
# the seed spans several inserts and merges are stopped, so the summary holds
# unmerged rows and the new SQL must group and sum them. Also asserts the system
# log TTL from logs.xml. CH_MEASURE=1 prints read_rows/read_bytes per query.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$dir/lib.sh"
repo="$(cd "$dir/../../.." && pwd)"
stats="$repo/apps/analytics/src/app/api/stats"

fail() { echo "FAIL: $*"; exit 1; }
trap ch_down EXIT

ch_up || fail "container did not start"
out="$(ch_migrate apply 2>&1)" || fail "apply failed: $out"

# system.query_log keeps rows for the number of days logs.xml sets.
ttl="$(ch_query "SHOW CREATE TABLE system.query_log")"
echo "$ttl" | grep -oE 'TTL event_date[^\]*|ttl_only_drop_parts = [01]' || true
echo "$ttl" | grep -Eq 'TTL event_date \+ (toIntervalDay\(([0-9]+)\)|INTERVAL [0-9]+ DAY)' \
  || fail "system.query_log has no day TTL"

# Seed: six inserts (six parts) of 30,000 rows over the last ~10 days, today
# included. Merges stay stopped so the summary keeps one row group per insert.
ch_query "SYSTEM STOP MERGES analytics.daily_event_summary" || fail "stop merges"
ch_query "SYSTEM STOP MERGES analytics.telemetry_events" || fail "stop merges"
for batch in 0 1 2 3 4 5; do
  ch_query "INSERT INTO analytics.telemetry_events (event, sessionId, timestamp, url, userAgent, country, device_type, browser, data)
    SELECT
      arrayElement(['PageView','Page View','MusicPlay','Music Play','Interaction','Error','ClientError','Client_Error','Other'], 1 + (number + $batch) % 9),
      concat('s-', toString(intDiv(number, 10) % 3000)),
      now() - toIntervalSecond(((number * 7919 + $batch * 104729) % 864000)),
      concat('https://aazucena.com/p/', toString(number % 40), '/'),
      concat('ua-', toString(number % 500)),
      arrayElement(['US','PH','DE','','Unknown'], 1 + number % 5),
      'desktop', 'chrome', map('k', toString(number))
    FROM numbers(30000)" || fail "seed insert $batch"
done

parts="$(ch_query "SELECT count() FROM system.parts WHERE database = 'analytics' AND table = 'daily_event_summary' AND active")"
[ "$parts" -gt 1 ] || fail "summary has $parts part(s); the seed must leave several"
rows="$(ch_query "SELECT count() FROM analytics.daily_event_summary")"
days="$(ch_query "SELECT uniqExact(event_date) FROM analytics.daily_event_summary")"
[ "$rows" -gt "$days" ] || fail "summary rows ($rows) are already one per day ($days); nothing unmerged"
echo "seed: $parts summary parts, $rows rows over $days days (unmerged)"

# Old SQL: what the sentinel route ran on raw events.
old_current="(SELECT count() FROM analytics.telemetry_events WHERE toDate(timestamp) = today()) as current_volume"
old_avg="(SELECT count() / 7 FROM analytics.telemetry_events WHERE toDate(timestamp) >= subtractDays(today(), 7) AND toDate(timestamp) < today()) as avg_volume"
# The queries that stay raw, copied from their routes (for the measurements).
raw_geo="SELECT country, uniq(cityHash64(userAgent)) as visitors FROM analytics.telemetry_events WHERE timestamp >= subtractDays(now(), 30) AND event = 'PageView' AND country != '' AND country != 'Unknown' GROUP BY country ORDER BY visitors DESC"
raw_stream="SELECT toStartOfMonth(timestamp) as date, event, count() as count FROM analytics.telemetry_events GROUP BY date, event ORDER BY date ASC"
raw_heat="SELECT toDate(timestamp) as date, count() as count FROM analytics.telemetry_events WHERE timestamp >= now() - INTERVAL 365 DAY GROUP BY date ORDER BY date ASC"
raw_journeys="SELECT sessionId, count() as event_count, min(timestamp) as start_time, max(timestamp) as end_time, anyLast(country) as country, anyLast(device_type) as device, anyLast(browser) as browser, groupUniqArray(event) as unique_events FROM analytics.telemetry_events GROUP BY sessionId ORDER BY end_time DESC LIMIT 50"
raw_logs="SELECT id, event, timestamp, url, sessionId, country, data FROM analytics.telemetry_events ORDER BY timestamp DESC LIMIT 100"

measure() { # label sql
  ch_query "$2 SETTINGS log_comment = '$1' FORMAT Null" >/dev/null || fail "measure $1"
}

measure old-sentinel-volume "SELECT $old_current, $old_avg"
measure raw-traffic-geo "$raw_geo"
measure raw-trends-stream "$raw_stream"
measure raw-trends-heatmap "$raw_heat"
measure raw-journeys-list "$raw_journeys"
measure raw-logs "$raw_logs"

# New SQL: the two sentinel lines, taken from the route so the route is what is tested.
route="$stats/sentinel/route.ts"
new_current="$(grep 'as current_volume' "$route" | sed -e 's/^[[:space:]]*//' -e 's/,[[:space:]]*$//')"
new_avg="$(grep 'as avg_volume' "$route" | sed -e 's/^[[:space:]]*//' -e 's/,[[:space:]]*$//')"
if ! echo "$new_current$new_avg" | grep -q daily_event_summary; then
  [ -z "${CH_MEASURE:-}" ] || { ch_query "SYSTEM FLUSH LOGS"; ch_query "SELECT log_comment, read_rows, read_bytes FROM system.query_log WHERE type = 'QueryFinish' AND log_comment != '' ORDER BY event_time FORMAT TSV"; }
  fail "sentinel route still reads raw telemetry_events for the volume anomaly"
fi
echo "$new_current$new_avg" | grep -q 'telemetry_events' && fail "sentinel volume lines still name telemetry_events"
echo "$new_current$new_avg" | grep -q 'sum(total_events)' || fail "new sentinel SQL does not sum total_events"

old="$(ch_query "SELECT $old_current, $old_avg FORMAT TSV")"
new="$(ch_query "SELECT $new_current, $new_avg FORMAT TSV")"
echo "old: $old"
echo "new: $new"
[ "$old" = "$new" ] || fail "sentinel volumes differ: old '$old', new '$new'"
measure new-sentinel-volume "SELECT $new_current, $new_avg"

# Same again with the tables empty of today's rows: zero must stay zero. (Mutations
# wait for merges, so they are started again here.)
ch_query "SYSTEM START MERGES analytics.daily_event_summary"; ch_query "SYSTEM START MERGES analytics.telemetry_events"
ch_query "ALTER TABLE analytics.daily_event_summary DELETE WHERE event_date = today() SETTINGS mutations_sync = 2" >/dev/null || fail "delete today"
ch_query "ALTER TABLE analytics.telemetry_events DELETE WHERE toDate(timestamp) = today() SETTINGS mutations_sync = 2" >/dev/null || fail "delete today raw"
[ "$(ch_query "SELECT $old_current, $old_avg FORMAT TSV")" = "$(ch_query "SELECT $new_current, $new_avg FORMAT TSV")" ] \
  || fail "volumes differ when today is empty"

if [ -n "${CH_MEASURE:-}" ]; then
  ch_query "SYSTEM FLUSH LOGS"
  ch_query "SELECT log_comment, read_rows, read_bytes FROM system.query_log WHERE type = 'QueryFinish' AND log_comment != '' ORDER BY event_time FORMAT TSV"
fi
echo "summary-queries ok"
