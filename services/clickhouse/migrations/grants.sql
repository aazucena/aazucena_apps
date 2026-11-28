-- Grants for the service users, re-applied by `migrate.sh apply` on every run,
-- after the users exist and before pending migrations (a grant names a table,
-- so it may precede the table). GRANT is idempotent. Not a versioned
-- migration: the runner never records this file.

-- Telemetry ingestion user: INSERT-only on the tables ingest writes.
GRANT INSERT ON analytics.telemetry_events_buffer TO telemetry_ingest;
-- From 26.x an insert into a Buffer table also needs INSERT on its
-- destination table (24.12 did not check it).
GRANT INSERT ON analytics.telemetry_events TO telemetry_ingest;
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

-- Dashboard viewer user: SELECT-only on the analytics database and its views.
GRANT SELECT ON analytics.* TO dashboard_viewer;

-- View definer (cannot log in): every materialized view runs with these rights.
-- Reads the views' source tables, writes their rollups. A new view adds its
-- source and target here.
GRANT SELECT ON analytics.telemetry_events TO mv_definer;
GRANT SELECT ON analytics.ai_intelligence TO mv_definer;
GRANT SELECT ON analytics.music_playback TO mv_definer;
GRANT SELECT ON analytics.form_submissions TO mv_definer;
GRANT SELECT ON analytics.easter_egg_completions TO mv_definer;
GRANT INSERT ON analytics.daily_event_summary TO mv_definer;
GRANT INSERT ON analytics.daily_ai_summary TO mv_definer;
GRANT INSERT ON analytics.daily_performance_vitals TO mv_definer;
GRANT INSERT ON analytics.hourly_performance_vitals TO mv_definer;
GRANT INSERT ON analytics.daily_music_summary TO mv_definer;
GRANT INSERT ON analytics.daily_form_summary TO mv_definer;
GRANT INSERT ON analytics.daily_egg_summary TO mv_definer;
