-- V010: drop the Buffer table in front of telemetry_events.
-- Async inserts (async_insert=1 from the ingest client) replace it. migrate.sh
-- refuses to run this file while the buffer still holds rows, because dropping
-- a Buffer table discards what it has not flushed. Idempotent.

DROP TABLE IF EXISTS analytics.telemetry_events_buffer;
