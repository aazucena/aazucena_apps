-- A volume made by the old init scripts before 05-07 existed: 01, 02, 04 and
-- the 03 users and grants, copied from scripts/ at commit 5628670b.
-- One change: 26.x refuses to create the legacy daily_performance_vitals
-- (plain columns outside the AggregatingMergeTree sorting key), so it carries
-- SETTINGS allow_dimensions_outside_sorting_key = 1 to recreate the shape that
-- 24.12 made. The columns are the legacy ones; adopt sees what production has.
-- The passwords are throwaway test literals.

-- ===== 01_init_analytics_schema.sql
CREATE DATABASE IF NOT EXISTS analytics;

CREATE TABLE IF NOT EXISTS analytics.telemetry_events
(
    `id`           UUID DEFAULT generateUUIDv4(),
    `timestamp`    DateTime('UTC') DEFAULT now() CODEC(Delta, LZ4),
    `event`        LowCardinality(String),
    `url`          String CODEC(ZSTD(1)),
    `sessionId`    String,
    `userAgent`    String CODEC(ZSTD(1)),
    `ip_address`   IPv4,
    `country`      LowCardinality(String),
    `device_type`  LowCardinality(String),
    `os`           LowCardinality(String),
    `browser`      LowCardinality(String),
    `data`         Map(String, String)
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)
ORDER BY (event, toDate(timestamp), sessionId, timestamp)
TTL timestamp + INTERVAL 90 DAY
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.telemetry_events_buffer AS analytics.telemetry_events
ENGINE = Buffer(analytics, telemetry_events, 16, 10, 100, 10000, 1000000, 10000000, 100000000);

CREATE TABLE IF NOT EXISTS analytics.ai_intelligence (
    `timestamp`     DateTime('UTC') DEFAULT now() CODEC(Delta, LZ4),
    `trace_id`      String,
    `agent_name`    LowCardinality(String),
    `model`         LowCardinality(String),
    `input_tokens`  UInt32,
    `output_tokens` UInt32,
    `cost_usd`      Float64,
    `savings_usd`   Float64,
    `latency_ms`    UInt32,
    `form_type`     LowCardinality(String),
    `sessionId`     String
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)
ORDER BY (agent_name, model, timestamp)
TTL timestamp + INTERVAL 180 DAY
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.music_playback
(
    `timestamp`       DateTime('UTC') DEFAULT now() CODEC(Delta, LZ4),
    `track_id`        String,
    `track_title`     LowCardinality(String),
    `artist_name`     LowCardinality(String),
    `genre`           LowCardinality(String),
    `completion_pct`  UInt8,
    `is_download`     UInt8,
    `sessionId`       String
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)
ORDER BY (track_title, timestamp)
TTL timestamp + INTERVAL 180 DAY
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.system_integrity
(
    `timestamp`    DateTime('UTC') DEFAULT now() CODEC(DoubleDelta, LZ4),
    `service`      LowCardinality(String),
    `status`       LowCardinality(String),
    `latency_ms`   UInt32,
    `error_count`  UInt32 DEFAULT 0,
    `payload_size` UInt32 DEFAULT 0,
    `message`      String DEFAULT '' CODEC(ZSTD(1))
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)
ORDER BY (service, timestamp)
TTL timestamp + INTERVAL 14 DAY
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.error_traces
(
    `timestamp`   DateTime('UTC') DEFAULT now() CODEC(Delta, LZ4),
    `issue_id`    String,
    `level`       LowCardinality(String),
    `message`     String CODEC(ZSTD(1)),
    `culprit`     String CODEC(ZSTD(1)),
    `release`     String,
    `environment` LowCardinality(String),
    `url`         String CODEC(ZSTD(1)),
    `user_id`     String,
    `tags`        Array(LowCardinality(String)),
    `sentry_url`  String CODEC(ZSTD(1))
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)
ORDER BY (level, timestamp)
TTL timestamp + INTERVAL 30 DAY
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.financial_ledger
(
    `timestamp`      DateTime('UTC') CODEC(Delta, LZ4),
    `transaction_id` String,
    `provider`       LowCardinality(String),
    `amount`         Float64,
    `currency`       LowCardinality(String),
    `type`           LowCardinality(String),
    `status`         LowCardinality(String),
    `sessionId`      String,
    `customer_email` String CODEC(ZSTD(1)),
    `metadata`       Map(String, String)
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)
ORDER BY (provider, status, timestamp)
TTL timestamp + INTERVAL 365 DAY
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.vercel_traffic_daily
(
    `date` Date,
    `project_id` String,
    `pageviews` UInt64,
    `visitors` UInt32,
    `bounces` UInt32,
    `total_visits` UInt32,
    `avg_duration_sec` UInt16,
    `country` LowCardinality(String),
    `referrer_domain` LowCardinality(String),
    `device_type` LowCardinality(String)
)
ENGINE = SummingMergeTree()
PARTITION BY toYYYYMM(date)
ORDER BY (date, project_id, country, referrer_domain, device_type)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.vercel_analytics_events
(
    `timestamp` DateTime('UTC') CODEC(Delta, LZ4),
    `id` String,
    `source` LowCardinality(String),
    `host` String CODEC(ZSTD(1)),
    `path` String CODEC(ZSTD(1)),
    `ua` String CODEC(ZSTD(1)),
    `country` LowCardinality(String),
    `city` String CODEC(ZSTD(1)),
    `browser` LowCardinality(String),
    `os` LowCardinality(String),
    `device` LowCardinality(String),
    `referer` String CODEC(ZSTD(1)),
    `project_id` String,
    `environment` LowCardinality(String)
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)
ORDER BY (timestamp, project_id)
SETTINGS index_granularity = 8192;

CREATE TABLE IF NOT EXISTS analytics.ai_trajectories
(
    `timestamp`     DateTime('UTC') DEFAULT now() CODEC(Delta, LZ4),
    `trajectory_id` String,
    `step_index`    UInt32,
    `state`         String CODEC(ZSTD(1)), -- Serialized JSON state
    `action`        LowCardinality(String),
    `reward`        Float32,
    `metadata`      String CODEC(ZSTD(1)), -- Serialized JSON metadata
    `sessionId`     String
)
ENGINE = MergeTree()
PARTITION BY toYYYYMM(timestamp)
ORDER BY (trajectory_id, step_index, timestamp)
TTL timestamp + INTERVAL 90 DAY
SETTINGS index_granularity = 8192;

-- ===== 02_materialized_views.sql
-- 🚀 AZUCENA_LYTICS // ClickHouse Performance Layer
-- Phase 4.4: Materialized Views for Accelerated Dashboards

-- NOTE: If you are getting "UNKNOWN_IDENTIFIER" errors, it means the tables exist with an old schema.
-- Uncomment these lines to reset them:
-- DROP TABLE IF EXISTS analytics.mv_daily_event_summary;
-- DROP TABLE IF EXISTS analytics.daily_event_summary;
-- DROP TABLE IF EXISTS analytics.mv_daily_ai_summary;
-- DROP TABLE IF EXISTS analytics.daily_ai_summary;
-- DROP TABLE IF EXISTS analytics.mv_daily_performance_vitals;
-- DROP TABLE IF EXISTS analytics.daily_performance_vitals;
-- DROP TABLE IF EXISTS analytics.mv_hourly_performance_vitals;
-- DROP TABLE IF EXISTS analytics.hourly_performance_vitals;
-- DROP TABLE IF EXISTS analytics.mv_daily_music_summary;
-- DROP TABLE IF EXISTS analytics.daily_music_summary;

-- 1. DAILY EVENT SUMMARY
CREATE TABLE IF NOT EXISTS analytics.daily_event_summary
(
    `event_date` Date,
    `total_events` UInt64,
    `page_views` UInt64,
    `music_plays` UInt64,
    `interactions` UInt64,
    `errors` UInt64,
    `unique_visitors` AggregateFunction(uniqCombined, String)
)
ENGINE = SummingMergeTree()
PARTITION BY toYYYYMM(event_date)
ORDER BY (event_date)
TTL event_date + INTERVAL 730 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.mv_daily_event_summary
TO analytics.daily_event_summary
AS SELECT
    toDate(timestamp) AS event_date,
    count() AS total_events,
    countIf(event = 'PageView' OR event = 'Page View') AS page_views,
    countIf(event = 'MusicPlay' OR event = 'Music Play') AS music_plays,
    countIf(event = 'Interaction') AS interactions,
    countIf(event = 'Error' OR event = 'ClientError' OR event = 'Client_Error') AS errors,
    uniqCombinedState(sessionId) AS unique_visitors
FROM analytics.telemetry_events
GROUP BY event_date;

-- 2. DAILY AI INTELLIGENCE SUMMARY
CREATE TABLE IF NOT EXISTS analytics.daily_ai_summary
(
    `event_date` Date,
    `agent_name` LowCardinality(String),
    `model` LowCardinality(String),
    `total_calls` UInt64,
    `input_tokens` UInt64,
    `output_tokens` UInt64,
    `total_cost_usd` Float64,
    `total_savings_usd` Float64,
    `avg_latency_ms` AggregateFunction(avg, UInt32)
)
ENGINE = SummingMergeTree()
PARTITION BY toYYYYMM(event_date)
ORDER BY (event_date, agent_name, model)
TTL event_date + INTERVAL 730 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.mv_daily_ai_summary
TO analytics.daily_ai_summary
AS SELECT
    toDate(timestamp) AS event_date,
    agent_name,
    model,
    count() AS total_calls,
    sum(input_tokens) AS input_tokens,
    sum(output_tokens) AS output_tokens,
    sum(cost_usd) AS total_cost_usd,
    sum(savings_usd) AS total_savings_usd,
    avgState(latency_ms) AS avg_latency_ms
FROM analytics.ai_intelligence
GROUP BY event_date, agent_name, model;

-- 3. DAILY PERFORMANCE VITALS
CREATE TABLE IF NOT EXISTS analytics.daily_performance_vitals
(
    `event_date` Date,
    `metric_name` LowCardinality(String),
    `vitals_state` AggregateFunction(quantiles(0.75, 0.90, 0.99), Float64),
    `avg_latency` AggregateFunction(avg, Float64),
    `total_samples` UInt64,
    `good_samples` UInt64
)
ENGINE = AggregatingMergeTree()
PARTITION BY toYYYYMM(event_date)
ORDER BY (event_date, metric_name)
TTL event_date + INTERVAL 730 DAY
SETTINGS allow_dimensions_outside_sorting_key = 1;

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.mv_daily_performance_vitals
TO analytics.daily_performance_vitals
AS SELECT
    toDate(timestamp) AS event_date,
    data['metric_name'] AS metric_name,
    quantilesState(0.75, 0.90, 0.99)(toFloat64(data['value'])) AS vitals_state,
    avgState(toFloat64(data['value'])) AS avg_latency,
    count() AS total_samples,
    countIf(data['rating'] = 'good') AS good_samples
FROM analytics.telemetry_events
WHERE event = 'PerformanceMetric'
GROUP BY event_date, metric_name;

-- 4. HOURLY PERFORMANCE VITALS
CREATE TABLE IF NOT EXISTS analytics.hourly_performance_vitals
(
    `event_hour` DateTime,
    `metric_name` LowCardinality(String),
    `avg_latency` Float64,
    `total_samples` UInt64
)
ENGINE = SummingMergeTree()
PARTITION BY toYYYYMM(event_hour)
ORDER BY (event_hour, metric_name)
TTL event_hour + INTERVAL 90 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.mv_hourly_performance_vitals
TO analytics.hourly_performance_vitals
AS SELECT
    toStartOfHour(timestamp) AS event_hour,
    data['metric_name'] AS metric_name,
    avg(toFloat64(data['value'])) AS avg_latency,
    count() AS total_samples
FROM analytics.telemetry_events
WHERE event = 'PerformanceMetric'
GROUP BY event_hour, metric_name;

-- 5. DAILY MUSIC SUMMARY
CREATE TABLE IF NOT EXISTS analytics.daily_music_summary
(
    `event_date` Date,
    `track_title` LowCardinality(String),
    `genre` LowCardinality(String),
    `total_plays` UInt64,
    `total_downloads` UInt64,
    `unique_listeners` AggregateFunction(uniqCombined, String),
    `avg_completion_pct` AggregateFunction(avg, UInt8)
)
ENGINE = SummingMergeTree()
PARTITION BY toYYYYMM(event_date)
ORDER BY (event_date, track_title, genre)
TTL event_date + INTERVAL 730 DAY;

CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.mv_daily_music_summary
TO analytics.daily_music_summary
AS SELECT
    toDate(timestamp) AS event_date,
    track_title,
    genre,
    count() AS total_plays,
    sum(is_download) AS total_downloads,
    uniqCombinedState(sessionId) AS unique_listeners,
    avgState(completion_pct) AS avg_completion_pct
FROM analytics.music_playback
GROUP BY event_date, track_title, genre;

-- ===== 03_rbac_security (users and grants)
CREATE USER IF NOT EXISTS telemetry_ingest IDENTIFIED WITH sha256_password BY 'fixture-old-ingest-pass';
CREATE USER IF NOT EXISTS dashboard_viewer IDENTIFIED WITH sha256_password BY 'fixture-old-viewer-pass';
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
GRANT SELECT ON analytics.* TO dashboard_viewer;

-- ===== 04_data_retention_ttl.sql
-- 🧹 AZUCENA_LYTICS // Data Retention (TTL) Strategy
-- Phase 5.1: Tiered Storage Optimization

-- 1. SHORT-TERM OPERATIONAL DATA (30 Days or less)
-- High frequency pulse data that loses utility quickly.
ALTER TABLE analytics.system_integrity MODIFY TTL timestamp + INTERVAL 14 DAY;
ALTER TABLE analytics.error_traces MODIFY TTL timestamp + INTERVAL 30 DAY;

-- 2. BEHAVIORAL & TRAJECTORY DATA (90 Days)
-- Provides a 3-month window for user journey auditing.
ALTER TABLE analytics.telemetry_events MODIFY TTL timestamp + INTERVAL 90 DAY;
ALTER TABLE analytics.ai_trajectories MODIFY TTL timestamp + INTERVAL 90 DAY;
ALTER TABLE analytics.hourly_performance_vitals MODIFY TTL event_hour + INTERVAL 90 DAY;

-- 3. AUDITING & ENGAGEMENT DATA (180 - 365 Days)
-- Financial and cost data kept longer for auditing.
ALTER TABLE analytics.ai_intelligence MODIFY TTL timestamp + INTERVAL 180 DAY;
ALTER TABLE analytics.music_playback MODIFY TTL timestamp + INTERVAL 180 DAY;
ALTER TABLE analytics.financial_ledger MODIFY TTL timestamp + INTERVAL 365 DAY;
-- TTL for easter_egg_completions and form_submissions is defined inline in 06_easter_eggs_forms.sql

-- 3b. EXTERNAL TRAFFIC DATA (1 Year)
-- Vercel log drain data — no personal data, but still bounded.
ALTER TABLE analytics.vercel_traffic_daily MODIFY TTL date + INTERVAL 365 DAY;
ALTER TABLE analytics.vercel_analytics_events MODIFY TTL timestamp + INTERVAL 365 DAY;

-- 4. LONG-TERM SUMMARIES (2 Years)
-- Pre-aggregated data for year-over-year growth analysis.
ALTER TABLE analytics.daily_event_summary MODIFY TTL event_date + INTERVAL 730 DAY;
ALTER TABLE analytics.daily_ai_summary MODIFY TTL event_date + INTERVAL 730 DAY;
ALTER TABLE analytics.daily_performance_vitals MODIFY TTL event_date + INTERVAL 730 DAY;
ALTER TABLE analytics.daily_music_summary MODIFY TTL event_date + INTERVAL 730 DAY;
-- TTL for daily_form_summary and daily_egg_summary is defined inline in 06_easter_eggs_forms.sql

-- 5. VERIFICATION
-- SELECT name, extract(create_table_query, 'TTL [^\n]+') AS ttl_expr FROM system.tables WHERE database = 'analytics' ORDER BY name;
