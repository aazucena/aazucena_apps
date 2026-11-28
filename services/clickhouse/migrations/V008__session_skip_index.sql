-- V008: session lookups: the sort key leads with event and date, so a query by
-- sessionId alone scans every granule. A bloom filter skips the ones that
-- cannot hold the session.
ALTER TABLE analytics.telemetry_events ADD INDEX IF NOT EXISTS idx_session sessionId TYPE bloom_filter(0.01) GRANULARITY 4;
ALTER TABLE analytics.telemetry_events MATERIALIZE INDEX idx_session SETTINGS mutations_sync = 2;
