-- V009: content dimension for the Journey page: one row per page, keyed by URL path
-- (no origin, query or trailing slash). Written by content_writer from the CMS;
-- a re-write with a newer updated_at replaces the row (read with FINAL).
CREATE TABLE IF NOT EXISTS analytics.content
(
    `url`          String,
    `title`        String,
    `content_type` LowCardinality(String),
    `tags`         Array(String),
    `updated_at`   DateTime
)
ENGINE = ReplacingMergeTree(updated_at)
ORDER BY url;
