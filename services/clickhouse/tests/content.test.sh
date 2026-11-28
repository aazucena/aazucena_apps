#!/usr/bin/env bash
# V010 adds analytics.content; content_writer may only insert into it, and a
# telemetry url joins to its title through the journeys route's normalisation.
set -u
dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$dir/lib.sh"

fail() { echo "FAIL: $*"; exit 1; }
trap ch_down EXIT

ch_up || fail "container did not start"
out="$(ch_migrate apply 2>&1)" || fail "apply failed: $out"

as_writer() {
  docker exec "$CH_NAME" clickhouse-client --user content_writer --password "$CH_CONTENT_WRITER_PASSWORD" --query "$1"
}

as_writer "INSERT INTO analytics.content (url, title, content_type, tags, updated_at) VALUES ('/projects/rps-royale', 'RPS Royale', 'project', ['React','Svelte'], now())" \
  || fail "content_writer cannot insert into analytics.content"
as_writer "SELECT count() FROM analytics.telemetry_events" >/dev/null 2>&1 \
  && fail "content_writer can read telemetry_events"

# Same rule as normalizeUrlPath in apps/analytics/src/lib/url-path.ts.
norm="if(url = '', NULL, if(path(url) IN ('', '/'), '/', trimRight(path(url), '/')))"
ch_query "INSERT INTO analytics.telemetry_events (event, sessionId, url) VALUES ('PageView', 's1', 'https://aazucena.com/projects/rps-royale/?ref=x#top')" || fail "telemetry insert"
got="$(ch_query "SELECT c.title, c.content_type FROM (SELECT $norm AS p FROM analytics.telemetry_events WHERE sessionId = 's1') AS t LEFT JOIN analytics.content AS c FINAL ON c.url = t.p FORMAT TSV")"
[ "$got" = "$(printf 'RPS Royale\tproject')" ] || fail "join returned '$got'"

# A re-written row replaces the old one; FINAL returns one row.
as_writer "INSERT INTO analytics.content (url, title, content_type, tags, updated_at) VALUES ('/projects/rps-royale', 'RPS Royale 2', 'project', [], now() + 5)" || fail "second insert"
[ "$(ch_query "SELECT title FROM analytics.content FINAL WHERE url = '/projects/rps-royale'")" = "RPS Royale 2" ] || fail "FINAL did not keep the newest row"

# Normalisation cases: each row's url joins (or not) as normalizeUrlPath says.
as_writer "INSERT INTO analytics.content (url, title, content_type, tags, updated_at) VALUES ('/', 'Home', 'page', [], now())" || fail "home insert"
# The join expression below is the one in the journeys route.
title_for() {
  ch_query "SELECT ifNull(c.title, 'NULL') FROM (SELECT $norm AS p FROM (SELECT '$1' AS url)) AS t LEFT JOIN analytics.content AS c FINAL ON c.url = t.p SETTINGS join_use_nulls = 1 FORMAT TSV"
}
expect_title() {
  local got; got="$(title_for "$1")"
  [ "$got" = "$2" ] || fail "url '$1' gave title '$got', want '$2'"
}
expect_title '' NULL
expect_title '/projects/rps-royale' 'RPS Royale 2'
expect_title 'https://aazucena.com/projects/rps-royale' 'RPS Royale 2'
expect_title 'https://aazucena.com' Home
expect_title 'https://aazucena.com/' Home

# apply refuses without the writer password.
out="$(docker exec -e CLICKHOUSE_CONTENT_WRITER_PASSWORD= "$CH_NAME" /opt/clickhouse-migrations/migrate.sh apply 2>&1)" && fail "apply passed without the content writer password"
echo "$out" | grep -q CLICKHOUSE_CONTENT_WRITER_PASSWORD || fail "no message naming the variable: $out"
echo "content ok"
