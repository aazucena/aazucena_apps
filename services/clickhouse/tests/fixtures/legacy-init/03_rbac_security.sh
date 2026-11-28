#!/usr/bin/env bash
# AZUCENA_LYTICS // ClickHouse RBAC security layer.
# Runs from /docker-entrypoint-initdb.d on a fresh volume. User passwords come
# from the environment and are never written to the repo or echoed.
set -eu

: "${CLICKHOUSE_INGEST_PASSWORD:?CLICKHOUSE_INGEST_PASSWORD must be set to create telemetry_ingest}"
: "${CLICKHOUSE_VIEWER_PASSWORD:?CLICKHOUSE_VIEWER_PASSWORD must be set to create dashboard_viewer}"

# Entry point credentials of the image (the default user when none are set).
client=(clickhouse-client --host 127.0.0.1 --user "${CLICKHOUSE_USER:-default}")
if [ -n "${CLICKHOUSE_PASSWORD:-}" ]; then
  client+=(--password "$CLICKHOUSE_PASSWORD")
fi

# SQL string literal: escape backslashes, then single quotes.
sql_literal() {
  local v=${1//\\/\\\\}
  v=${v//\'/\\\'}
  printf "'%s'" "$v"
}

ingest_pw=$(sql_literal "$CLICKHOUSE_INGEST_PASSWORD")
viewer_pw=$(sql_literal "$CLICKHOUSE_VIEWER_PASSWORD")

# 1. Telemetry ingestion user: INSERT-only on buffer and intelligence tables.
# 2. Dashboard viewer user: SELECT-only on the analytics database and its views.
"${client[@]}" --multiquery <<SQL
CREATE USER IF NOT EXISTS telemetry_ingest IDENTIFIED WITH sha256_password BY ${ingest_pw};

GRANT INSERT ON analytics.telemetry_events_buffer TO telemetry_ingest;
GRANT INSERT ON analytics.ai_intelligence TO telemetry_ingest;
GRANT INSERT ON analytics.music_playback TO telemetry_ingest;
GRANT INSERT ON analytics.system_integrity TO telemetry_ingest;
GRANT INSERT ON analytics.error_traces TO telemetry_ingest;
GRANT INSERT ON analytics.financial_ledger TO telemetry_ingest;
GRANT INSERT ON analytics.vercel_analytics_events TO telemetry_ingest;
GRANT INSERT ON analytics.ai_trajectories TO telemetry_ingest;
GRANT INSERT ON analytics.form_submissions TO telemetry_ingest;
GRANT INSERT ON analytics.easter_egg_completions TO telemetry_ingest;
GRANT INSERT ON analytics.raw_ingest TO telemetry_ingest;

CREATE USER IF NOT EXISTS dashboard_viewer IDENTIFIED WITH sha256_password BY ${viewer_pw};

GRANT SELECT ON analytics.* TO dashboard_viewer;
SQL

echo "03_rbac_security: users telemetry_ingest and dashboard_viewer ready"
