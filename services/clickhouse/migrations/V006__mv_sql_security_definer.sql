-- V006: run every materialized view with the rights of mv_definer.
-- Views made by the legacy init scripts have no SQL SECURITY clause, so a push
-- checks the inserting user: telemetry_ingest then needs SELECT on the source
-- columns, and without it every insert into a view's source table fails (with
-- wait_for_async_insert=0, silently). mv_definer cannot log in; migrate.sh
-- creates it before any file runs and grants.sql gives it SELECT on the source
-- tables and INSERT on the rollups. Safe to re-run; on a fresh volume the
-- baseline already creates the views this way.

ALTER TABLE analytics.mv_daily_event_summary MODIFY SQL SECURITY DEFINER DEFINER = mv_definer;
ALTER TABLE analytics.mv_daily_ai_summary MODIFY SQL SECURITY DEFINER DEFINER = mv_definer;
ALTER TABLE analytics.mv_daily_performance_vitals MODIFY SQL SECURITY DEFINER DEFINER = mv_definer;
ALTER TABLE analytics.mv_hourly_performance_vitals MODIFY SQL SECURITY DEFINER DEFINER = mv_definer;
ALTER TABLE analytics.mv_daily_music_summary MODIFY SQL SECURITY DEFINER DEFINER = mv_definer;
ALTER TABLE analytics.mv_daily_form_summary MODIFY SQL SECURITY DEFINER DEFINER = mv_definer;
ALTER TABLE analytics.mv_daily_egg_summary MODIFY SQL SECURITY DEFINER DEFINER = mv_definer;
