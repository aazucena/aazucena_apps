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
- **Inserts:** the ingest route inserts straight into `telemetry_events` with async inserts (`async_insert=1`, `wait_for_async_insert=0`). `V010` drops the old Buffer table.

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

| File          | What it does                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------------- |
| `V001`–`V005` | Baseline: the schema the old init scripts 01, 02, 04, 05 and 07 made                               |
| `V006`        | Materialized views switch to `SQL SECURITY DEFINER` as `mv_definer`                                |
| `V007`        | `telemetry_ingest` gets INSERT on `telemetry_events`                                               |
| `V008`        | Session skip index on the 90-day telemetry table; waits for the build (`mutations_sync = 2`)       |
| `V009`        | `content` table and the `content_writer` user (INSERT on `analytics.content` only)                 |
| `V010`        | Drops the Buffer table; refuses while it holds rows or was written in the last 10 minutes          |
| `V011`        | `visitor_reactions_log` table (visitor reactions to Rin's answers); `telemetry_ingest` gets INSERT |

To add one, create `Vnnn__name.sql` and run `apply`. Never edit an applied file; `apply` refuses on a changed checksum.

It connects with `CLICKHOUSE_USER` / `CLICKHOUSE_PASSWORD` from the environment (that user needs access management: `CLICKHOUSE_DEFAULT_ACCESS_MANAGEMENT=1`) and records each file with its checksum in `analytics.schema_migrations`. `apply` refuses to run when an applied file has changed, and refuses a volume that has tables but no records until `adopt` has checked it. `adopt` records each baseline file whose tables all exist with the baseline columns (or a known legacy shape), leaves files whose tables are missing for `apply`, and stops without recording anything when a table has any other shape. Take a backup before running it on production.

Every materialized view runs with `SQL SECURITY DEFINER` as `mv_definer`, a user that cannot log in (`HOST NONE`, random password), which `apply` creates; `grants.sql` gives it SELECT on the views' source tables and INSERT on their rollups. `telemetry_ingest` therefore needs INSERT only. `V006` switches the views made by the old init scripts. Those views check the inserting user's rights, so every ingest insert into a table with a view fails: `ai_intelligence`, `music_playback`, `form_submissions`, `easter_egg_completions` and `telemetry_events`. On 24.12 the source row is lost along with its rollup, and since the app does not wait for async inserts, nobody sees an error. `V006` stops that loss. A new view adds its source and rollup to the `mv_definer` grants, and every new view is created with `DEFINER = mv_definer SQL SECURITY DEFINER` (a test enforces it).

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

`bash services/clickhouse/tests/run.sh` runs every `tests/*.test.sh` (Docker required). `migrations.test.sh` covers the runner; `upgrade.test.sh` follows the owner runbook below: a volume made on 24.12 by the old init scripts (`tests/fixtures/legacy-init`), step 1 there, the pinned image on the same volume, `adopt`, `apply --to V009`, then the buffer drop. `backup.test.sh` runs backup, retention and restore against a local S3 server (versitygw), then `apply` on the restored server; `inserts.test.sh`, `session-index.test.sh`, `content.test.sh` and `memory-and-version.test.sh` cover V007–V010, the memory cap and the pinned tag. `no-committed-secrets.test.sh` fails when a file outside `tests/` (Markdown aside) holds a literal `IDENTIFIED ... BY '...'` password.

## 🧭 Owner runbook: moving production onto this setup

Merging this branch to `main` deploys the analytics app on Vercel, and that app needs ClickHouse on the 26.8 image with migrations up to `V009`. Its ingest route writes `telemetry_events` directly, which the legacy views on 24.12 refuse (the route does not wait for async inserts, so those rows would vanish with no error), and its journeys route joins `analytics.content` (`V009`). The ClickHouse service deploys separately on Railway. So ClickHouse moves first, from this branch, and the merge comes after it. Do these in order; `upgrade.test.sh` runs the same sequence against a copy of the 24.12 volume.

1. **On the current 24.12 image, rotate both passwords and add one grant, by hand.** `migrate.sh` is not on that image yet. Run `clickhouse-client` on the Railway service as the admin user:

   ```sql
   ALTER USER telemetry_ingest IDENTIFIED WITH sha256_password BY '<new ingest password>';
   ALTER USER dashboard_viewer IDENTIFIED WITH sha256_password BY '<new viewer password>';
   GRANT INSERT ON analytics.telemetry_events TO telemetry_ingest;
   ```

   Set the new values as `CLICKHOUSE_INGEST_PASSWORD` and `CLICKHOUSE_VIEWER_PASSWORD` on the Railway ClickHouse service and in the analytics app's Vercel environment, and redeploy the analytics app that is live now (from `main`; only its passwords change). It keeps writing the Buffer table. Every later `apply` sets the passwords from these variables, so they stay in sync.

2. **Send the production schema dump, and compare it before `adopt`.** Send `SHOW CREATE TABLE` for every table in `analytics`, `system.users`, `system.grants`, and rows and bytes per table (`system.parts`, active parts). Compare the columns against the baseline:

   ```sql
   SELECT table, name, type FROM system.columns WHERE database = 'analytics' ORDER BY table, position FORMAT TSV
   ```

   Diff that output against `migrations/baseline-columns.tsv`. The legacy rollups match `migrations/legacy-columns.tsv` instead, and `adopt` accepts them. Any other difference (for example `form_submissions` in the shape script 06 made) makes `adopt` stop without recording anything, so settle it before step 4. Also say how the ClickHouse service deploys on Railway (automatically from a branch, or by hand); step 4 depends on it.

3. **Railway settings and the first backup.**
   - Set the ClickHouse service's memory limit to about 2 GB (the 1.5 GB cap in `memory.xml` sits inside it).
   - Set `CLICKHOUSE_CONTENT_WRITER_PASSWORD` on the ClickHouse service.
   - Create the Railway bucket and its credentials. Add a cron service built from this directory's `Dockerfile` (this branch), with the start command `/opt/clickhouse-migrations/backup.sh` and a daily schedule. Give it the `BACKUP_S3_*` variables, `BACKUP_RETENTION_DAYS`, `CLICKHOUSE_USER` and `CLICKHOUSE_PASSWORD` (the admin user), and `CLICKHOUSE_HOST` set to the ClickHouse service's private hostname (`<service>.railway.internal`).
   - Run the cron service once by hand and check that `clickhouse/analytics-<timestamp>/.complete` exists in the bucket. Do not go on without a complete backup.

4. **Off-peak, deploy the ClickHouse service from this branch, then migrate right away.** Deploy the service from this branch (point the Railway service's source branch at it, or run `railway up` from `services/clickhouse` on this branch). If you use `railway up` and the service still deploys from `main`, turn its automatic deploys off first. Either way, push nothing to `main` until step 5: a push there would redeploy the 24.12 image onto a volume that 26.8 has already used, and the older server may not start on it. As soon as the 26.8 image is up, run on the service (`railway ssh`):

   ```bash
   /opt/clickhouse-migrations/migrate.sh adopt
   /opt/clickhouse-migrations/migrate.sh apply --to V009
   /opt/clickhouse-migrations/migrate.sh status   # exit 2: V010 and V011 are pending
   ```

   Keep the gap between the image switch and `apply` to minutes. The live app's Buffer rows survive it (the upgrade test checks this), but until `V006` runs, inserts into the tables with a view (`ai_intelligence`, `music_playback`, `form_submissions`, `easter_egg_completions`) keep failing, as they do on 24.12 today. `V008` builds the session index over the 90-day telemetry table and `apply` waits for the build. That is why this step runs off-peak, and why migration files run with a one-hour client `receive_timeout`. If the client still times out, the server keeps building. Wait until `SELECT count() FROM system.mutations WHERE database = 'analytics' AND table = 'telemetry_events' AND is_done = 0` returns 0, then run `apply --to V009` again, still off-peak: the re-run materializes the index a second time.

5. **Only now merge this branch to `main`.** First, if no earlier runbook did it, turn off auto-deploy on the websocket service (step 1 of `services/websocket/README.md`): the merge must not deploy it. **The merge deploys the analytics app on Vercel**: the ingest route that writes `telemetry_events` directly, and the journeys route that joins `analytics.content`. After the deploy, run this twice a few minutes apart and check that the count rises:

   ```sql
   SELECT count() FROM analytics.telemetry_events WHERE timestamp > now() - INTERVAL 10 MINUTE
   ```

   Then point the ClickHouse service and the backup cron service back at `main` (and turn automatic deploys back on if you turned them off). Left on this branch, any later push to it redeploys production ClickHouse.

6. **At least 10 minutes after that deploy, drop the Buffer table:**

   ```bash
   clickhouse-client --query "OPTIMIZE TABLE analytics.telemetry_events_buffer"
   /opt/clickhouse-migrations/migrate.sh apply
   /opt/clickhouse-migrations/migrate.sh status   # exit 0
   ```

   `V010` refuses while the buffer holds rows, or while `system.query_log` shows an insert into it in the last 10 minutes (something, such as an old deployment, still writes it). Find and stop the writer, wait, run `OPTIMIZE` again and re-run `apply`.

   The same `apply` also runs `V011` (the `visitor_reactions_log` table for Rin's visitor reactions). Run it before the first reaction is sent: until then the analytics ingest route fails every `visitor_reaction` insert, and the engine drops the log write without telling the visitor.

   After `V010`, do not roll the analytics app back on Vercel to a deployment from before the merge. That deployment writes the Buffer table, which no longer exists, and because its inserts don't wait for the server, the writes vanish without an error. Roll forward with a fix instead.

**If ClickHouse cannot deploy from this branch.** If Railway deploys the ClickHouse service only from `main` and you would rather not deploy it from the branch, step 4 cannot come before the merge, and the merge would ship the new routes to a 24.12 server. The alternative, not built, is to make the analytics app safe on the old schema first: an environment variable for the ingest table (the buffer until `apply --to V009` has run, then `telemetry_events`), and a journeys route that leaves titles empty while `analytics.content` does not exist. With those, the merge can come first, then steps 4 and 6, with the variable switched in between.

Known gap: production's legacy rollup tables (AggregatingMergeTree with plain columns outside the sorting key) still lose counts on merge. It is a backlog item; a later migration rebuilds them.
