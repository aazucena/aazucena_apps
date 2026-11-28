# 📊 AAZUCENA_LYTICS // ClickHouse OLAP Node

This service provides the high-performance OLAP (Online Analytical Processing) backbone for the portfolio's telemetry and engineering intelligence.

## 🚀 Role

- **Data Warehouse:** Stores high-volume telemetry events, AI trajectories, and system integrity logs.
- **Aggregation:** Uses Materialized Views (`mv_daily_event_summary`, etc.) to accelerate dashboard queries.
- **Security:** Implements RBAC (Role-Based Access Control) with restricted users for ingestion and viewing.

## 🛠️ Tech Stack

- **Engine:** ClickHouse Server 26.8 LTS, one pinned tag (`26.8.49.6-alpine`) in `Dockerfile` and `compose.yml`. Move both together; never `latest`.
- **Interface:** `clickhouse-connect` (Python) / HTTP (Port 8123)
- **Memory:** `memory.xml` caps the server process at 1.5 GB (`max_server_memory_usage`) inside a 2 GB container limit.
- **Inserts:** the ingest route inserts straight into `telemetry_events` with async inserts (`async_insert=1`, `wait_for_async_insert=0`). The old Buffer table is gone (`V008`).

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
/opt/clickhouse-migrations/migrate.sh status   # exit 0 up to date, 2 pending or changed, 1 error (connection, auth, query)
/opt/clickhouse-migrations/migrate.sh adopt    # once, on a volume made by the old init scripts
/opt/clickhouse-migrations/migrate.sh apply    # users and grants, then pending files
/opt/clickhouse-migrations/migrate.sh apply --to V009   # the same, stopping after V009; lists what is still pending
```

`--to` takes an existing version (`Vnnn`); anything else exits 1 before anything changes. A target that is already applied prints `nothing to apply` and exits 0.

The migrations:

| File          | What it does                                                                                 |
| ------------- | -------------------------------------------------------------------------------------------- |
| `V001`–`V005` | Baseline: the schema the old init scripts 01, 02, 04, 05 and 07 made                         |
| `V006`        | Materialized views switch to `SQL SECURITY DEFINER` as `mv_definer`                          |
| `V007`        | `telemetry_ingest` gets INSERT on `telemetry_events`                                         |
| `V008`        | Drops the Buffer table; refuses while `StorageBufferRows` is not 0                           |
| `V009`        | Session skip index on the 90-day telemetry table; waits for the build (`mutations_sync = 2`) |
| `V010`        | `content` table and the `content_writer` user (INSERT on `analytics.content` only)           |

To add one, create `Vnnn__name.sql` and run `apply`. Never edit an applied file; `apply` refuses on a changed checksum.

It connects with `CLICKHOUSE_USER` / `CLICKHOUSE_PASSWORD` from the environment (that user needs access management: `CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1`) and records each file with its checksum in `analytics.schema_migrations`. `apply` refuses to run when an applied file has changed, and refuses a volume that has tables but no records until `adopt` has checked it. `adopt` records each baseline file whose tables all exist with the baseline columns (or a known legacy shape), leaves files whose tables are missing for `apply`, and stops without recording anything when a table has any other shape. Take a backup before running it on production.

Every materialized view runs with `SQL SECURITY DEFINER` as `mv_definer`, a user that cannot log in (`HOST NONE`, random password), which `apply` creates; `grants.sql` gives it SELECT on the views' source tables and INSERT on their rollups. `telemetry_ingest` therefore needs INSERT only. `V006` switches views made by the old init scripts, which checked the inserting user's rights and so rejected ingest into every table with a view. A new view adds its source and rollup to the `mv_definer` grants, and every new view is created with `DEFINER = mv_definer SQL SECURITY DEFINER` (a test enforces it).

A 24.12 volume attaches on 26.8 with its rows intact; the upgrade test proves it, and no compatibility setting is needed.

## 🔗 Integration

- **Ingestion:** Receives data via the Analytics Dashboard's ingestion API.
- **Querying:** Queried by the `intel-engine` and `analytics` app for real-time insights.

## 💾 Backups and restore

`backup.sh` writes a native `BACKUP DATABASE analytics` to an S3-compatible bucket (a Railway bucket now; AWS later by changing the variables, no code change). It runs in this image, so a Railway cron service on the same image runs it daily.

| Variable                                                 | Meaning                       |
| -------------------------------------------------------- | ----------------------------- |
| `BACKUP_S3_ENDPOINT`                                     | `https://host`, path style    |
| `BACKUP_S3_BUCKET`                                       | bucket name                   |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | bucket credentials            |
| `BACKUP_S3_REGION`                                       | optional, default `us-east-1` |
| `BACKUP_RETENTION_DAYS`                                  | optional, default 14          |

Plus `CLICKHOUSE_HOST` (default `localhost`), `CLICKHOUSE_USER` and `CLICKHOUSE_PASSWORD`.

Each backup lands in `clickhouse/analytics-<UTC timestamp>/` and gets a `.complete` object only after `BACKUP` succeeded. A backup without the marker never counts as good, and retention never removes the newest complete one. ClickHouse masks the S3 secret in `system.query_log`.

To restore onto an empty server (no `analytics` database):

```bash
/opt/clickhouse-migrations/restore.sh 20261128T031500Z
/opt/clickhouse-migrations/migrate.sh apply   # users and grants are not in the backup
```

## 🔑 User passwords and rotation

`migrate.sh apply` creates `telemetry_ingest`, `dashboard_viewer` and `content_writer` (insert-only on `analytics.content`) and sets their passwords from `CLICKHOUSE_INGEST_PASSWORD`, `CLICKHOUSE_VIEWER_PASSWORD` and `CLICKHOUSE_CONTENT_WRITER_PASSWORD` (it aborts if any is unset). No password lives in the repo.

This section is for rotations after adoption (`migrate.sh` is on the 26.8 image and `adopt` has run). Before adoption, rotate by hand: runbook step 1 below.

The two previous passwords were committed in plaintext, and git history still holds them. To rotate:

1. Set `CLICKHOUSE_INGEST_PASSWORD` and `CLICKHOUSE_VIEWER_PASSWORD` to new values on the Railway service.
2. Run `/opt/clickhouse-migrations/migrate.sh apply` on the service.
3. Set the same values as `CLICKHOUSE_INGEST_PASSWORD` and `CLICKHOUSE_VIEWER_PASSWORD` in the analytics app's Vercel environment and redeploy.

## 🧪 Tests

`bash services/clickhouse/tests/run.sh` runs every `tests/*.test.sh` (Docker required). `migrations.test.sh` covers the runner; `upgrade.test.sh` builds a volume on 24.12 with the old init scripts (`tests/fixtures/legacy-init`), starts the pinned image on it, then runs `adopt` and `apply`. `backup.test.sh` runs backup, retention and restore against a local MinIO; `inserts.test.sh`, `session-index.test.sh`, `content.test.sh` and `memory-and-version.test.sh` cover V007–V010, the memory cap and the pinned tag. `no-committed-secrets.test.sh` fails when a file outside `tests/` (Markdown aside) holds a literal `IDENTIFIED ... BY '...'` password.

## 🧭 Owner runbook: moving production onto this setup

Do these in order. Step 1 changes users and one grant; the schema changes only in step 6.

1. **Rotate both passwords now, by hand, on the current 24.12 image.** `migrate.sh` is not on that image and `apply` would refuse the unadopted volume, so do not use the rotation section yet. Run `clickhouse-client` on the Railway service as the admin user:

   ```sql
   ALTER USER telemetry_ingest IDENTIFIED WITH sha256_password BY '<new ingest password>';
   ALTER USER dashboard_viewer IDENTIFIED WITH sha256_password BY '<new viewer password>';
   GRANT INSERT ON analytics.telemetry_events TO telemetry_ingest;
   ```

   Then set the new values as `CLICKHOUSE_INGEST_PASSWORD` and `CLICKHOUSE_VIEWER_PASSWORD` on the Railway service and in the analytics app's Vercel environment, and redeploy analytics. The `GRANT` closes the gap for step 5: the new ingest route writes `telemetry_events` as `telemetry_ingest`, so it can deploy before the image switch. The later `apply` (step 6) keeps passwords and grants in sync with these variables.

2. **Send the production schema dump before any migration runs:** `SHOW CREATE TABLE` for every table in `analytics`, `system.users`, `system.grants`, and rows and bytes per table (`system.parts`, active parts). Say how the ClickHouse service deploys on Railway (auto from a branch, or manual). `adopt` stops safely when production's `form_submissions` has the shape script 06 made, so the dump settles that first.
3. **Set up backups.** Create the Railway bucket and its credentials, set the `BACKUP_S3_*` variables, add a Railway cron service that runs `backup.sh` daily on this image, and pick `BACKUP_RETENTION_DAYS`. Run one backup by hand and check the `.complete` object exists.
4. **Set the Railway memory limit to about 2 GB** (the 1.5 GB cap in `memory.xml` sits inside it) and set `CLICKHOUSE_CONTENT_WRITER_PASSWORD` on the ClickHouse service.
5. **Deploy the analytics app to Vercel first.** Its new ingest route writes `telemetry_events` directly. Only after that deploys, switch the ClickHouse service to the 26.8 image.
6. **Right after the image switch, run `migrate.sh adopt`, then `migrate.sh apply`** on the service (`railway ssh`). Do not wait: on 26.8 the Buffer table needs the grant `apply` adds, and `V006` ends the silent rollup data loss. `V009` rebuilds an index on the 90-day telemetry table, so run `apply` off-peak. Finish with `migrate.sh status` (exit 0).
7. **If `V008` refuses** because the Buffer table still holds rows, run `OPTIMIZE TABLE analytics.telemetry_events_buffer` and run `apply` again.

Known gap: production's legacy rollup tables (AggregatingMergeTree with plain columns outside the sorting key) still lose counts on merge. It is a backlog item; a later migration rebuilds them.
