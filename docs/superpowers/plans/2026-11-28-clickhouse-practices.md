# ClickHouse Practices Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the analytics ClickHouse cheaper and more reliable: no committed passwords, a memory ceiling, one pinned version, versioned migrations, async inserts, fast session lookups, a content table, and off-volume backups; plus the doc fixes left from the Plausible removal.

**Architecture:** `services/clickhouse` gains a `migrations/` folder and a `migrate.sh` runner (bash + `clickhouse-client`) baked into the image and triggered by the owner, not at boot. A bash test harness under `services/clickhouse/tests/` boots the pinned image with Docker, applies migrations and checks results; CircleCI runs it. The analytics app gets Vitest for its two pure helpers.

**Tech Stack:** ClickHouse (pinned LTS, alpine image), bash, Docker, MinIO (S3 stand-in for backup tests), Next.js 16 API routes, Vitest, CircleCI.

**Spec:** `docs/features/clickhouse-and-intel-bridge.md` (the ClickHouse half; intel-bridge is a separate plan)

## Global Constraints

- Production changes (Railway memory limit, migrations on the live volume, password rotation, backups) happen only on the owner's go, with a backup taken first; this plan builds and tests them locally and documents the owner's steps.
- `max_server_memory_usage` = `1610612736` (1.5 GB); Railway service memory limit about 2 GB (owner sets it).
- One exact ClickHouse image tag (a current LTS, alpine) in both `Dockerfile` and `compose.yml`; no `latest`. Every ClickHouse version bump waits for the owner (no auto-merge).
- Migrations are a gated, owner-triggered step; a mismatch never blocks server startup.
- Existing analytics data is never dropped.
- No secrets in the repo; ClickHouse user passwords come from environment variables: `CLICKHOUSE_INGEST_PASSWORD`, `CLICKHOUSE_VIEWER_PASSWORD`, `CLICKHOUSE_CONTENT_WRITER_PASSWORD`.
- Backups go to a Railway storage bucket (S3-compatible); pointing at AWS S3 later is configuration only.
- One commit per concern; emoji subject format; explicit `git add` paths; no AI attribution; commit locally, never push.
- No live calls to external services in tests (MinIO and ClickHouse run locally in Docker).

## Review Focus

1. **Existing production volume with only `01`–`04` applied.** Adoption must record what exists, apply only what is missing, and never recreate or drop a table (Task 3 test: adopt against a `01`–`04` fixture).
2. **Production shape that differs from the baseline** (for example a hand-made `form_submissions` with `tags` as String). Adoption must stop with a report and change nothing (Task 3 test).
3. **Runner re-run.** Running `apply` twice applies nothing the second time and exits 0 (Task 3 test).
4. **Ingest during the buffer switch.** Events posted after the route switch land in `telemetry_events`; the buffer drop migration refuses to run while the buffer still holds rows (Task 4 test).
5. **Backup with a missing or wrong bucket credential.** The backup script exits non-zero with a clear message and writes nothing partial it would later mistake for a good backup (Task 7 test).

---

### Task 1: Passwords out of the repo

**Files:**

- Delete: `services/clickhouse/scripts/03_rbac_security.sql`
- Create: `services/clickhouse/scripts/03_rbac_security.sh`
- Create: `services/clickhouse/tests/no-committed-secrets.test.sh`
- Create: `services/clickhouse/tests/run.sh`
- Modify: `services/clickhouse/README.md` (rotation steps)

**Interfaces:**

- Produces: `tests/run.sh` runs every `tests/*.test.sh` and exits non-zero if any fails; later tasks add tests to the folder.

- [ ] **Step 1: Write the failing test** `no-committed-secrets.test.sh`: fails if any file under `services/clickhouse` (excluding `tests/`) matches `IDENTIFIED[^;]*BY[[:space:]]*'` (a literal password).

- [ ] **Step 2: Run it**

Run: `bash services/clickhouse/tests/run.sh`
Expected: FAIL naming `scripts/03_rbac_security.sql`.

- [ ] **Step 3: Replace the SQL with `03_rbac_security.sh`** (the image's init runs `*.sh` too): creates `telemetry_ingest` and `dashboard_viewer` with `sha256_password` from `CLICKHOUSE_INGEST_PASSWORD` and `CLICKHOUSE_VIEWER_PASSWORD`, exits non-zero with a message if either is unset, then applies the same grants as the old file. Passwords passed to `clickhouse-client` via `--param_` or a here-doc, never echoed.

- [ ] **Step 4: README rotation steps**: set the two variables on Railway, then run `ALTER USER telemetry_ingest IDENTIFIED WITH sha256_password BY '…'` (and the viewer) through `clickhouse-client` on the service, and update the analytics app's matching env vars on Vercel. State that git history still holds the old values, so rotation is required.

- [ ] **Step 5: Verify**

Run: `bash services/clickhouse/tests/run.sh`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add services/clickhouse/scripts/03_rbac_security.sql services/clickhouse/scripts/03_rbac_security.sh services/clickhouse/tests/run.sh services/clickhouse/tests/no-committed-secrets.test.sh services/clickhouse/README.md
git commit -m "🔒 fix(clickhouse): take user passwords from the environment"
```

---

### Task 2: Memory ceiling and one version

**Files:**

- Create: `services/clickhouse/memory.xml` (config.d: `max_server_memory_usage` 1610612736)
- Modify: `services/clickhouse/default-profile-low-resources-overrides.xml` (add `max_memory_usage` 1000000000 to the default profile)
- Modify: `services/clickhouse/Dockerfile` (pinned tag; copy `memory.xml` to `/etc/clickhouse-server/config.d/`)
- Modify: `services/clickhouse/compose.yml` (same pinned tag; mount `memory.xml`; one data mount and one logs mount, removing the duplicate `./data` and `./logs` binds)
- Create: `services/clickhouse/tests/lib.sh`
- Create: `services/clickhouse/tests/memory-and-version.test.sh`

**Interfaces:**

- Produces: `tests/lib.sh` with `ch_up` (builds the service `Dockerfile` and starts a throwaway container with a fresh volume and test passwords, waits for `/ping`), `ch_query "<sql>"` (prints the result), `ch_down` (removes container and volume). Every later harness test uses these.

- [ ] **Step 1: Write the failing test** `memory-and-version.test.sh`: asserts the `FROM` tag in `Dockerfile` equals the `image:` tag in `compose.yml` and is not `latest`; then `ch_up` and asserts `SELECT value FROM system.server_settings WHERE name = 'max_server_memory_usage'` = `1610612736` and `SELECT getSetting('max_memory_usage')` = `1000000000`.

- [ ] **Step 2: Run it**

Run: `bash services/clickhouse/tests/run.sh`
Expected: FAIL (tags differ; memory setting absent).

- [ ] **Step 3: Pin the current LTS alpine tag in both files, add `memory.xml` and the profile limit, fix the mounts**

- [ ] **Step 4: Verify**

Run: `bash services/clickhouse/tests/run.sh && docker compose config -q && echo ok`
Expected: all tests PASS; `ok`.

- [ ] **Step 5: Commit**

```bash
git add services/clickhouse/memory.xml services/clickhouse/default-profile-low-resources-overrides.xml services/clickhouse/Dockerfile services/clickhouse/compose.yml services/clickhouse/tests/lib.sh services/clickhouse/tests/memory-and-version.test.sh
git commit -m "💰 fix(clickhouse): cap memory at 1.5 gb and pin one image tag"
```

---

### Task 3: Versioned migrations and the runner

**Files:**

- Create: `services/clickhouse/migrations/V001__analytics_schema.sql` … `V006__bronze_layer.sql`: the baseline from `scripts/01`, `02`, `04`, `05`, `07` (in that order; `03` users and grants move to the runner, `06` is dropped because it redefines exactly the same six objects as `05` with conflicting types; `05`'s shape is what ingest writes, e.g. `tags` as an array)
- Create: `services/clickhouse/migrations/grants.sql` (the grants from `03`, re-applied on every run)
- Create: `services/clickhouse/migrate.sh`
- Create: `services/clickhouse/migrations/baseline-columns.tsv` (generated, see Step 5)
- Delete: `services/clickhouse/scripts/` (all of it, including `03_rbac_security.sh` from Task 1, whose job moves to the runner)
- Modify: `services/clickhouse/Dockerfile` (copy `migrations/` and `migrate.sh` to `/opt/clickhouse-migrations/`; no init scripts)
- Modify: `services/clickhouse/compose.yml` (mount the same, no `docker-entrypoint-initdb.d`)
- Create: `services/clickhouse/tests/migrations.test.sh`
- Create: `services/clickhouse/tests/fixtures/v01-v04.sql` (the old `01`, `02`, `04` scripts plus `03` grants, i.e. a volume made before `05`–`07`)
- Modify: `.circleci/config.yml` (job `clickhouse_migrations`: runs `services/clickhouse/tests/run.sh` on a machine executor with Docker; in the main-only workflow)

**Interfaces:**

- Consumes: `tests/lib.sh` (`ch_up`, `ch_query`, `ch_down`).
- Produces: `migrate.sh <status|apply|adopt>`, reading connection settings from `CLICKHOUSE_USER`, `CLICKHOUSE_PASSWORD`, `CLICKHOUSE_HOST` (default `localhost`), and user passwords from the three `CLICKHOUSE_*_PASSWORD` variables. Records applied files in `analytics.schema_migrations (version String, name String, checksum String, applied_at DateTime) ENGINE = MergeTree ORDER BY version`.
  - `status`: lists applied, pending, and checksum mismatches; exit 0, or 2 when anything is pending or mismatched.
  - `apply`: refuses (exit 1) on any checksum mismatch; applies pending files in version order, each recorded after it succeeds; then ensures users (`CREATE USER IF NOT EXISTS` + `ALTER USER … IDENTIFIED WITH sha256_password BY` from the env, so rotating a variable and re-running rotates the password) and re-applies `grants.sql`.
  - The spec's "pending migrations show as a health warning" is wired in the intel-bridge plan: its monitor list runs `migrate.sh status` and reports the exit code (0 OK, 2 warning). This plan only guarantees that exit-code contract.
  - `adopt`: for a volume made by the old init scripts. Compares `system.columns` for database `analytics` with `baseline-columns.tsv`; for each baseline file whose tables all exist with matching names and types it records the file as applied; any table that exists with a different shape stops the run with a report (table, column, expected, found) and records nothing; files whose tables don't exist are left pending for `apply`.

- [ ] **Step 1: Write the failing tests** in `migrations.test.sh`:
  - `apply on an empty volume`: `apply` exits 0; `status` exits 0; `schema_migrations` has 6 rows; `telemetry_events`, `form_submissions`, `raw_ingest` exist; `telemetry_ingest` can `INSERT` into `analytics.system_integrity`.
  - `apply twice`: the second `apply` applies nothing and exits 0.
  - `checksum mismatch`: edit a recorded file in the container's copy; `apply` exits 1 and `status` exits 2.
  - `adopt a v01–v04 volume`: load `fixtures/v01-v04.sql`, insert one row into `telemetry_events`; `adopt` records V001–V003 (the files whose tables exist), `apply` then creates the `05`/`07` objects; the inserted row is still there.
  - `adopt stops on a different shape`: create `analytics.form_submissions` with `tags Nullable(String)`; `adopt` exits non-zero, prints `form_submissions tags`, and `schema_migrations` is empty.
  - `rotation`: change `CLICKHOUSE_INGEST_PASSWORD`, re-run `apply`; the new password authenticates and the old one fails.

- [ ] **Step 2: Run them**

Run: `bash services/clickhouse/tests/run.sh`
Expected: the migration tests FAIL (`migrate.sh` missing).

- [ ] **Step 3: Write the baseline files, `grants.sql` and `migrate.sh`; move the image and compose to the runner**

- [ ] **Step 4: Generate `baseline-columns.tsv`** from a fresh `apply`: `SELECT table, name, type FROM system.columns WHERE database = 'analytics' AND table != 'schema_migrations' ORDER BY table, position FORMAT TSV`. A test asserts the committed file equals a fresh generation.

- [ ] **Step 5: Verify**

Run: `bash services/clickhouse/tests/run.sh`
Expected: all PASS.

- [ ] **Step 6: Commit** (two commits: the runner and baseline, then the CI job)

```bash
git add services/clickhouse/migrations services/clickhouse/migrate.sh services/clickhouse/scripts services/clickhouse/Dockerfile services/clickhouse/compose.yml services/clickhouse/tests/migrations.test.sh services/clickhouse/tests/fixtures
git commit -m "✨ feat(clickhouse): versioned migrations with an owner-triggered runner"
git add .circleci/config.yml
git commit -m "👷 ci: boot clickhouse and run its migration tests"
```

---

### Task 4: Async inserts instead of the Buffer table

**Files:**

- Create: `services/clickhouse/migrations/V007__ingest_writes_telemetry.sql` (`GRANT INSERT ON analytics.telemetry_events TO telemetry_ingest`, also added to `grants.sql`)
- Create: `services/clickhouse/migrations/V008__drop_telemetry_buffer.sql`
- Modify: `apps/analytics/src/app/api/ingest/route.ts` (the `telemetry_event` case inserts into `analytics.telemetry_events`; the client already sends `async_insert=1, wait_for_async_insert=0`)
- Modify: `apps/analytics/src/app/api/stats/journeys/route.ts` (remove the `JSON.parse` branch for `data`, line 36; `data` is `Map(String, String)` and arrives as an object)
- Modify: `migrate.sh` (a pre-check hook, see Step 3)
- Create: `services/clickhouse/tests/inserts.test.sh`

**Interfaces:**

- Consumes: `migrate.sh apply` (Task 3).
- Produces: none.

- [ ] **Step 1: Write the failing tests** in `inserts.test.sh`:
  - `ingest user writes telemetry directly`: after `apply`, `telemetry_ingest` inserts a row into `analytics.telemetry_events` with `SETTINGS async_insert=1, wait_for_async_insert=1`; it is readable.
  - `buffer drop refuses while rows are pending`: with V007 applied, insert into `telemetry_events_buffer` and immediately run `apply`; it exits non-zero naming `telemetry_events_buffer` and the buffer still exists. After `OPTIMIZE TABLE analytics.telemetry_events_buffer` (forces a flush) `apply` drops it.

- [ ] **Step 2: Run them**

Run: `bash services/clickhouse/tests/run.sh`
Expected: the new tests FAIL.

- [ ] **Step 3: Implement**: V007; V008 `DROP TABLE IF EXISTS analytics.telemetry_events_buffer`; in `migrate.sh`, a guard before V008 that counts rows in the buffer (`SELECT count() FROM analytics.telemetry_events_buffer`) and stops if it is non-zero; switch the ingest route's table; remove the journeys `JSON.parse` branch.

- [ ] **Step 4: Verify**

Run: `bash services/clickhouse/tests/run.sh; pnpm --filter analytics type-check; pnpm --filter analytics lint`
Expected: all PASS; type-check clean; lint 0 errors.

- [ ] **Step 5: Commit**

```bash
git add services/clickhouse/migrations/V007__ingest_writes_telemetry.sql services/clickhouse/migrations/V008__drop_telemetry_buffer.sql services/clickhouse/migrations/grants.sql services/clickhouse/migrate.sh services/clickhouse/tests/inserts.test.sh apps/analytics/src/app/api/ingest/route.ts apps/analytics/src/app/api/stats/journeys/route.ts
git commit -m "⚡ perf(analytics): write telemetry with async inserts and retire the buffer table"
```

---

### Task 5: Fast session lookups

**Files:**

- Create: `services/clickhouse/migrations/V009__session_skip_index.sql` (`ALTER TABLE analytics.telemetry_events ADD INDEX IF NOT EXISTS idx_session sessionId TYPE bloom_filter(0.01) GRANULARITY 4`, then `ALTER TABLE analytics.telemetry_events MATERIALIZE INDEX idx_session`)
- Create: `services/clickhouse/tests/session-index.test.sh`

**Interfaces:**

- Consumes: `migrate.sh apply`.
- Produces: none.

- [ ] **Step 1: Write the failing test**: after `apply` without V009, insert 200,000 synthetic rows across 2,000 session IDs (`INSERT … SELECT` from `numbers()`); record `EXPLAIN indexes = 1 SELECT count() FROM analytics.telemetry_events WHERE sessionId = 's-42'`; assert the output names `idx_session` and that its selected granules are under 10% of the total.

- [ ] **Step 2: Run it**

Run: `bash services/clickhouse/tests/run.sh`
Expected: FAIL (`idx_session` absent).

- [ ] **Step 3: Add V009**

- [ ] **Step 4: Verify** (the same query also returns the same count before and after)

Run: `bash services/clickhouse/tests/run.sh`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add services/clickhouse/migrations/V009__session_skip_index.sql services/clickhouse/tests/session-index.test.sh
git commit -m "⚡ perf(clickhouse): skip index on telemetry session ids"
```

---

### Task 6: Content table for the Journey page

**Files:**

- Create: `services/clickhouse/migrations/V010__content_dimension.sql` (`analytics.content (url String, title String, content_type LowCardinality(String), tags Array(String), updated_at DateTime) ENGINE = ReplacingMergeTree(updated_at) ORDER BY url`)
- Modify: `migrate.sh` and `migrations/grants.sql` (user `content_writer` from `CLICKHOUSE_CONTENT_WRITER_PASSWORD`, `GRANT INSERT ON analytics.content`; `dashboard_viewer` already reads `analytics.*`)
- Create: `apps/analytics/src/lib/url-path.ts` (`normalizeUrlPath(url: string): string`)
- Create: `apps/analytics/src/lib/url-path.test.ts`
- Create: `apps/analytics/vitest.config.ts` and a `"test": "vitest run"` script in `apps/analytics/package.json`
- Modify: `apps/analytics/src/app/api/stats/journeys/route.ts` (each step carries `title` and `content_type` from `analytics.content` when its normalised path matches, else `null`; the UI falls back to the path)
- Modify: `apps/analytics/src/app/(dashboard)/journey/page.tsx` (show the title and type when present)
- Create: `services/clickhouse/tests/content.test.sh`

**Interfaces:**

- Produces: `normalizeUrlPath(url)` returns the path only: origin, query and fragment removed, trailing slash removed except for `/`. The ClickHouse side uses the same rule in SQL (`path()` of the URL, trailing slash trimmed). intel-engine's Strapi extractor (retrieval plan) writes rows with the path as `url` through `content_writer`.

- [ ] **Step 1: Write the failing tests**
  - `url-path.test.ts`: `normalizeUrlPath('https://aazucena.com/projects/rps-royale/?ref=x#top')` → `'/projects/rps-royale'`; `normalizeUrlPath('/blog/post')` → `'/blog/post'`; `normalizeUrlPath('https://aazucena.com/')` → `'/'`.
  - `content.test.sh`: after `apply`, `content_writer` inserts `('/projects/rps-royale','RPS Royale','project',['React','Svelte'],now())` and cannot `SELECT` from `analytics.telemetry_events`; a telemetry row with `url = 'https://aazucena.com/projects/rps-royale/'` joins to that title using the journeys route's normalisation SQL.

- [ ] **Step 2: Run them**

Run: `pnpm --filter analytics test; bash services/clickhouse/tests/run.sh`
Expected: FAIL (module and table missing).

- [ ] **Step 3: Implement** the migration, user and grant, `normalizeUrlPath`, the journeys join (a `LEFT JOIN analytics.content FINAL` on the normalised path) and the page display.

- [ ] **Step 4: Verify**

Run: `pnpm --filter analytics test; pnpm --filter analytics type-check; bash services/clickhouse/tests/run.sh`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add services/clickhouse/migrations/V010__content_dimension.sql services/clickhouse/migrations/grants.sql services/clickhouse/migrate.sh services/clickhouse/tests/content.test.sh apps/analytics/src/lib/url-path.ts apps/analytics/src/lib/url-path.test.ts apps/analytics/vitest.config.ts apps/analytics/package.json apps/analytics/src/app/api/stats/journeys/route.ts "apps/analytics/src/app/(dashboard)/journey/page.tsx"
git commit -m "✨ feat(analytics): journey steps show the content they visited"
```

---

### Task 7: Backups to a Railway bucket

**Files:**

- Modify: `services/clickhouse/backup.sh` (rewritten to run where `clickhouse-client` can reach the server, no `docker exec`)
- Create: `services/clickhouse/restore.sh`
- Create: `services/clickhouse/tests/backup.test.sh` (starts a local MinIO container as the bucket)

**Interfaces:**

- Produces:
  - `backup.sh`: reads `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`, `BACKUP_RETENTION_DAYS` (default 14); exits 1 naming any missing variable; runs `BACKUP DATABASE analytics TO S3('<endpoint>/<bucket>/clickhouse/analytics-<UTC timestamp>', …)`; on success writes a marker object `…/analytics-<timestamp>/.complete`; then removes backups older than the retention whose markers are older too, listing them with ClickHouse's `s3` table function. A backup without `.complete` is never counted as good.
  - `restore.sh <timestamp>`: `RESTORE DATABASE analytics FROM S3(…)` into an empty server.

- [ ] **Step 1: Write the failing tests** in `backup.test.sh`:
  - `missing credential`: unset `BACKUP_S3_SECRET_ACCESS_KEY`; `backup.sh` exits 1 and prints its name.
  - `wrong credential`: a bad secret; `backup.sh` exits non-zero and no `.complete` marker exists in MinIO.
  - `round trip`: `apply`, insert 1,000 telemetry rows, `backup.sh` exits 0 and the marker exists; `ch_down`, `ch_up` an empty server, `restore.sh <timestamp>`; the row count is 1,000.
  - `retention`: with `BACKUP_RETENTION_DAYS=0` and two completed backups, a third run leaves only the newest.

- [ ] **Step 2: Run them**

Run: `bash services/clickhouse/tests/run.sh`
Expected: the backup tests FAIL.

- [ ] **Step 3: Implement `backup.sh` and `restore.sh`**

- [ ] **Step 4: Verify**

Run: `bash services/clickhouse/tests/run.sh`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add services/clickhouse/backup.sh services/clickhouse/restore.sh services/clickhouse/tests/backup.test.sh
git commit -m "💾 feat(clickhouse): backups to an s3 bucket with retention and restore"
```

---

### Task 8: Docs, the doc fixes from the Plausible removal, and the owner runbook

**Files:**

- Modify: `services/clickhouse/README.md` (migrations, `migrate.sh` commands, backups and restore, rotation, the test harness)
- Modify: `docs/CONTEXT.md` (one paragraph under Critical Build Patterns: ClickHouse migrations are owner-triggered via `migrate.sh`, memory capped at 1.5 GB, one pinned tag; and "35 platform integrations" → 34)
- Modify: `docs/SECURITY_CHECKLIST.md:109-110`, `docs/features/logging-monitoring.md:15,32,67-68`, `docs/strapi/03-single-types.md:346-347,483`, `docs/README.md:268`, `docs/phase-4b-analytics-integration.md:402-406,500` (Plausible removed: drop the variables and fields, mark history as such)
- Modify: `docs/architecture.md:189`, `README.md:94,334`, `ROADMAP.md:77` ("35 platform integrations" → 34)
- Modify: `docs/next-release-backlog.md` (tick the ClickHouse items this plan covers; keep intel-bridge items open)

**Interfaces:**

- Consumes: Tasks 1–7.

- [ ] **Step 1: Update the docs listed above**

- [ ] **Step 2: Verify**

Run: `git grep -n -i "PUBLIC_PLAUSIBLE\|plausibleEnabled\|35 platform integrations" -- docs README.md ROADMAP.md ':!docs/features/plausible-*.md' ':!docs/superpowers/**'; pnpm exec prettier --check docs README.md ROADMAP.md`
Expected: no grep output; prettier clean.

- [ ] **Step 3: Commit** (two commits: the ClickHouse docs, then the Plausible and count fixes)

```bash
git add services/clickhouse/README.md docs/CONTEXT.md docs/next-release-backlog.md
git commit -m "📝 docs(clickhouse): migrations, backups, rotation and the memory cap"
git add docs/SECURITY_CHECKLIST.md docs/features/logging-monitoring.md docs/strapi/03-single-types.md docs/README.md docs/phase-4b-analytics-integration.md docs/architecture.md README.md ROADMAP.md
git commit -m "📝 docs: drop leftover plausible setup and fix the integration count"
```

- [ ] **Step 4: Report the owner's runbook** (not executed by the builder):
  1. Rotate both ClickHouse user passwords now (Task 1 README steps).
  2. Send the production schema dump: `SHOW CREATE TABLE` for every `analytics` table, `system.users`, `system.grants`, rows and bytes per table.
  3. Say how the ClickHouse service deploys on Railway (auto from a branch or manual).
  4. Create the Railway bucket and its credentials; set the backup variables; add a Railway cron service that runs `backup.sh` daily; pick the retention.
  5. Set the Railway memory limit to about 2 GB.
  6. After a backup: `migrate.sh adopt`, then `migrate.sh apply`, on the service (`railway ssh`), with the dump compared first.
  7. Set `CLICKHOUSE_CONTENT_WRITER_PASSWORD` on Railway for the content writer.
