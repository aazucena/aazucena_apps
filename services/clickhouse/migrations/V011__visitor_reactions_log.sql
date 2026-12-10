-- V011: log of visitor reactions to Rin's answers (emoji add/remove and the
-- "what I meant" confirmation). One row per change. visitor_hash is a hash of
-- the visitor id; no IP or geo is stored. Written by telemetry_ingest (INSERT only).
CREATE TABLE IF NOT EXISTS analytics.visitor_reactions_log
(
    `at`            DateTime64(3) DEFAULT now64(3),
    `trajectory_id` String,
    `visitor_hash`  String,
    `emoji`         String,
    `action`        LowCardinality(String),
    `meaning`       String,
    `tone`          LowCardinality(String),
    `score`         Nullable(Float32)
)
ENGINE = MergeTree
ORDER BY (trajectory_id, at)
TTL toDateTime(at) + INTERVAL 90 DAY;

GRANT INSERT ON analytics.visitor_reactions_log TO telemetry_ingest;
