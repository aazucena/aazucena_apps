# 📊 AAZUCENA_LYTICS // ClickHouse OLAP Node

This service provides the high-performance OLAP (Online Analytical Processing) backbone for the portfolio's telemetry and engineering intelligence.

## 🚀 Role

- **Data Warehouse:** Stores high-volume telemetry events, AI trajectories, and system integrity logs.
- **Aggregation:** Uses Materialized Views (`mv_daily_event_summary`, etc.) to accelerate dashboard queries.
- **Security:** Implements RBAC (Role-Based Access Control) with restricted users for ingestion and viewing.

## 🛠️ Tech Stack

- **Engine:** ClickHouse Server (Latest)
- **Interface:** `clickhouse-connect` (Python) / HTTP (Port 8123)
- **Optimization:** Low-resource configuration for <2GB RAM environments.

## 📁 Key Files

- `migrations/V001__analytics_schema.sql` … `V005__bronze_layer.sql`: the baseline schema (from the old init scripts 01, 02, 04, 05, 07).
- `migrations/grants.sql`: grants for the service users, re-applied on every `apply`.
- `migrations/baseline-columns.tsv`: columns of a fresh `apply`, which `adopt` compares against (a test keeps it current).
- `migrations/legacy-columns.tsv`: the rollup shapes the old init scripts made on 24.12, which `adopt` accepts as "legacy shape kept".
- `migrate.sh`: the owner-triggered runner (copied to `/opt/clickhouse-migrations/` in the image).
- `backup.sh` / `restore.sh <timestamp>`: native backups of `analytics` to an S3 bucket (`BACKUP_S3_*`, `BACKUP_RETENTION_DAYS`), with a `.complete` marker and retention.

## 🗂️ Migrations

Nothing runs at startup. The owner runs the runner inside the container (Railway shell, or `docker exec aazucena-clickhouse` locally):

```bash
/opt/clickhouse-migrations/migrate.sh status   # exit 0 up to date, 2 pending or changed
/opt/clickhouse-migrations/migrate.sh adopt    # once, on a volume made by the old init scripts
/opt/clickhouse-migrations/migrate.sh apply    # pending files, then users and grants
```

It connects with `CLICKHOUSE_USER` / `CLICKHOUSE_PASSWORD` from the environment (that user needs access management: `CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1`) and records each file with its checksum in `analytics.schema_migrations`. `apply` refuses to run when an applied file has changed, and refuses a volume that has tables but no records until `adopt` has checked it. `adopt` records each baseline file whose tables all exist with the baseline columns (or a known legacy shape), leaves files whose tables are missing for `apply`, and stops without recording anything when a table has any other shape. Take a backup before running it on production.

Every materialized view runs with `SQL SECURITY DEFINER` as `mv_definer`, a user that cannot log in (`HOST NONE`, random password), which `apply` creates; `grants.sql` gives it SELECT on the views' source tables and INSERT on their rollups. `telemetry_ingest` therefore needs INSERT only. `V006` switches views made by the old init scripts, which checked the inserting user's rights and so rejected ingest into every table with a view. A new view adds its source and rollup to the `mv_definer` grants.

## 🔗 Integration

- **Ingestion:** Receives data via the Analytics Dashboard's ingestion API.
- **Querying:** Queried by the `intel-engine` and `analytics` app for real-time insights.

## 🔑 User passwords and rotation

`migrate.sh apply` creates `telemetry_ingest`, `dashboard_viewer` and `content_writer` (insert-only on `analytics.content`) and sets their passwords from `CLICKHOUSE_INGEST_PASSWORD`, `CLICKHOUSE_VIEWER_PASSWORD` and `CLICKHOUSE_CONTENT_WRITER_PASSWORD` (it aborts if any is unset). No password lives in the repo.

The two previous passwords were committed in plaintext, and git history still holds them. To rotate:

1. Set `CLICKHOUSE_INGEST_PASSWORD` and `CLICKHOUSE_VIEWER_PASSWORD` to new values on the Railway service.
2. Run `/opt/clickhouse-migrations/migrate.sh apply` on the service.
3. Set the same values as `CLICKHOUSE_INGEST_PASSWORD` and `CLICKHOUSE_VIEWER_PASSWORD` in the analytics app's Vercel environment and redeploy.

## 🧪 Tests

`bash services/clickhouse/tests/run.sh` runs every `tests/*.test.sh` (Docker required). `migrations.test.sh` covers the runner; `upgrade.test.sh` builds a volume on 24.12 with the old init scripts (`tests/fixtures/legacy-init`), starts the pinned image on it, then runs `adopt` and `apply`. `no-committed-secrets.test.sh` fails when a file outside `tests/` (Markdown aside) holds a literal `IDENTIFIED ... BY '...'` password.
