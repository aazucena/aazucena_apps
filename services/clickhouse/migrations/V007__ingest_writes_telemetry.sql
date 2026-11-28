-- V007: the ingest user writes analytics.telemetry_events directly.
-- Telemetry used to go through telemetry_events_buffer; async inserts now do
-- the batching, so the route inserts into the destination table itself.
-- grants.sql holds the same grant on every run; this records it. Idempotent.

GRANT INSERT ON analytics.telemetry_events TO telemetry_ingest;
