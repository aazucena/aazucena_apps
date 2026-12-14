# Phase 5: Testing and Quality

**Status (2026-12-13):** current priority. Work is split into five plans, P1 to P5 (see the end of this doc). P1 and P2 (CI and the existing suites) are built; the owner's merge steps for P2 are in the backlog item "P2 merge runbook (owner)" in [next-release-backlog.md](./next-release-backlog.md). P3 (AI tests) is built (2026-12-07); P4a (Playwright fixtures, specs and CI) is built (2026-12-13); P4b (the remaining spec groups) is next. P1 is [`docs/superpowers/plans/2026-12-04-phase-5-p1-foundations.md`](./superpowers/plans/2026-12-04-phase-5-p1-foundations.md).

This is the spec the plans argue from. It records decisions the owner made on 2026-12-04, so a plan cites a section instead of re-opening it.

## Goal and scope

Every existing suite runs in CI, and both apps get smoke E2E tests. Phase 5 is about testing only. No new product features.

Decisions:

1. CI first, then E2E.
2. Unit tests run on every pull request. E2E runs on main.
3. Unit tests live in `__tests__/` folders (layout below).
4. Each app keeps its own `e2e/` folder. The shared Playwright setup lives in `@aazucena/config/playwright`.
5. Tests never touch the network.
6. Coverage is measured, not gated.

## What exists (as of 2026-12-06)

Thirteen JS workspaces have a `test` script (the table lists them, Storybook included), plus two Python services.

| Workspace                 | Tests                                         | What they cover                                                       |
| ------------------------- | --------------------------------------------- | --------------------------------------------------------------------- |
| `apps/portfolio`          | 98                                            | guards (Avra tokens, fonts), utilities, API clients                   |
| `apps/analytics`          | 64                                            | token guards, services, routes                                        |
| `apps/cms`                | 142                                           | icon field, slug and testimonial middleware, lifecycles (no database) |
| `packages/design-system`  | 188                                           | token, a11y, contrast and chart-colour guards                         |
| `packages/utils`          | 47                                            | utilities (coverage configured)                                       |
| `packages/hooks`          | 4                                             | hooks (coverage configured)                                           |
| `packages/icons`          | 35                                            | manifest and registry                                                 |
| `packages/api`            | 197                                           | validators, checked against the CMS schemas                           |
| `packages/config`         | 250                                           | shared configs, CI, deploy, secret-scan and layout guards             |
| `packages/visualizations` | 6                                             | heatmap sizing, neural node icon map                                  |
| `packages/forms`          | 3                                             | schemas                                                               |
| `services/websocket`      | 9 files                                       | token auth, rooms, `/emit`                                            |
| `packages/ui`             | none                                          | covered through Storybook, see below                                  |
| `services/intel-bridge`   | 87 pytest tests                               | health, reporter guards                                               |
| `services/intel-engine`   | 188 pytest tests (33 skip without a database) | retrieval, brain, embedders (DB tests use a pgvector container)       |
| `services/clickhouse`     | 8 shell tests                                 | migrations in Docker (`tests/run.sh`)                                 |
| `apps/storybook`          | 54 story files tagged `interaction-test`      | play functions, axe at `error`, Argos visual                          |

Gaps:

- intel-engine: `architect.py` and `navigator.py` are tested; `auditor.py` and `fiscal.py` were removed from the public brain (a visitor-facing assistant must not see the container file tree or spend data).
- `apps/portfolio/tests/example.spec.ts` was the Playwright generator sample; P4a replaced it with `apps/portfolio/e2e/`, and analytics has its own `e2e/` too.
- Coverage is configured only in `packages/hooks` and `packages/utils`.

## CI layout

CircleCI (`.circleci/config.yml`). `unit_tests` is the branch pipeline and runs on pull requests only: the owner turned on CircleCI's "Only build pull requests" project setting (a dashboard setting, not in the config), so a push to a branch with no pull request builds nothing. The workflow's `when` still excludes `main` and Renovate branches. It runs `setup`, then `verify_commits` (commitlint over the commits since the merge base with main) and `test_unit` (`pnpm turbo test --filter='!@aazucena/storybook'`, then `pnpm turbo type-check` with the same filter, then `pnpm turbo lint`), with no builds. On main, `quality_gate` runs the same checks (`verify_commits` does nothing there; the commits were checked on their pull request) plus the builds, Storybook tests and `service_health_smoke`. The three service suites (`clickhouse_migrations`, `intel_bridge_tests`, `intel_engine_tests`) run in `unit_tests` too, and in `quality_gate`. They share one job definition, so the `skip_unless_changed` command, right after `checkout`, decides at run time: on `main` it does nothing; elsewhere it fetches `main` (full history, unshallowing if needed, so the `...` merge base exists) and runs `scripts/ci/service-changed.sh FETCH_HEAD <paths>`, halting the job on exit 1. The script fails open: an unresolvable ref or a git error runs the suite. The skip step always adds `.circleci/config.yml` and `scripts/ci/service-changed.sh`, so a change to the CI wiring always runs every suite. Main-only: Storybook tests (`test_storybook`, `visual_storybook`). `test_portfolio` and `test_analytics` run the E2E suites on main. `service_health_smoke` (main only, in `quality_gate`, not in `unit_tests`) runs on a machine executor, one step per service: `scripts/ci/service-health-smoke.sh <websocket|intel-bridge|intel-engine>` builds the image with the Dockerfile and context Railway uses, boots it with placeholder secrets on a random localhost port, expects 200 JSON from `/health` within 60 s, and expects `docker stop -t 10` to finish within 10 s. Everything it creates is named `smoke-*` and removed on exit. It also prints one `smoke-baseline` line per service (image size, boot time, idle memory); nothing gates on those. Renovate branches run `icon_updates` only.

Target:

| When                                | Jobs                                                                                                                                                                                                       |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every push (non-main, non-Renovate) | `test_unit`: unit tests, type-check and lint for every workspace except Storybook. Python and ClickHouse service suites run when their service folder changed since `main`; otherwise the job halts early. |
| Main only                           | Playwright E2E for portfolio and analytics (Chromium only), container health checks, Storybook interaction and Argos visual tests, the service suites unconditionally.                                     |

Container health checks (`scripts/ci/service-health-smoke.sh`): build each service's Dockerfile as Railway does, run it with placeholder secrets, poll `GET /health` for 60 s, stop it and check it exits inside its shutdown budget.

## Baseline (local, 2026-12-06)

Measure-only numbers from `scripts/ci/service-health-smoke.sh`, on the local dev box (11.6 GB RAM, other containers running), not CI. Build times use a warm Docker layer cache, except where noted. Nothing gates on them, except the stop: a service must exit on SIGTERM before the 10 s limit (exit 137 fails). Before the `exec uvicorn` fix, intel-bridge and intel-engine took 10 s and were killed (exit 137); stop times are after it.

| Service      | Image (MB) | Boot to first 200 (s) | Idle memory | Build (s) | Stop (s), exit |
| ------------ | ---------- | --------------------- | ----------- | --------- | -------------- |
| websocket    | 165.1      | 0.7                   | 16.59 MiB   | 9         | 0.2, exit 0    |
| intel-bridge | 215.8      | 0.7                   | 48.22 MiB   | 13        | 0.5, exit 0    |
| intel-engine | 925.8      | 1.8                   | 138.9 MiB   | 45        | 1.0, exit 0    |

### Service performance baseline (2026-12-06, before any change)

Measured by `services/intel-engine/scripts/perf/brain_timing.py` (10 sequential runs after one warm-up, then a batch of 5 in parallel) and `scripts/ci/service-health-smoke.sh intel-engine`, on the same local box. The brain runs with a fake model (0.2 s per call), a fake retriever (0.2 s) and a telemetry stub that answers after 0.3 s, so the numbers show the engine's own waiting, not a provider's. Time is read where the brain yields each event; `first_event` is the first status event, and `first_token` is the first `token` event of the streamed answer (empty before Task 3). Each later task adds its after-number as a new column.

| Measure                              | Baseline median (ms) | Baseline p95 (ms) | After non-blocking telemetry, median (ms) | After p95 (ms) | After streaming, median (ms) | After p95 (ms) |
| ------------------------------------ | -------------------- | ----------------- | ----------------------------------------- | -------------- | ---------------------------- | -------------- |
| First event                          | 0.6                  | 0.8               | 0.5                                       | 0.6            | 0.4                          | 0.5            |
| First token                          | none yet             | none yet          | none yet                                  | none yet       | 614.7                        | 615.4          |
| Final answer sent                    | 3232.2               | 3234.6            | 824.1                                     | 825.1          | 618.5                        | 619.7          |
| Total                                | 3232.8               | 3235.2            | 824.5                                     | 825.4          | 619.1                        | 620.3          |
| 5 requests in parallel (whole batch) | 12924.0              | n/a               | 871.2                                     | n/a            | 660.7                        | n/a            |

The after columns (2026-12-07, Task 2) are 5 runs with the same stubs: the brain no longer waits for the 0.3 s telemetry stub, because the POSTs run as background tasks on a shared `httpx.AsyncClient`. Total drops by about 2.4 s: 8 telemetry sends per question x 0.3 s = 2.4 s. The parallel batch drops from 12.9 s to 0.87 s because the blocking `requests.post` no longer serializes the loop. With the stub at 0.0 s the same run gives 824.2 ms total and 878.9 ms for the batch, so what is left is the fake model and retriever delays (4 x 0.2 s). Prompts come from LangSmith's own prompt cache, set to a 300 s TTL at startup; the fake setup uses built-in prompts, so this run does not show that gain.

Per node, baseline, last run (ms): analyze intent 808.6, expert dispatcher 302.9, retrieve knowledge 806.6, generate response 808.6, validate response 504.6. Per node, after Task 2, last run (ms): analyze intent 205.4, expert dispatcher 1.7, retrieve knowledge 205.0, generate response 206.4, validate response 204.2. Postgres connections: not measured (no `TEST_DATABASE_URL`).

The streaming column (2026-12-07, Task 3) is 5 runs with the same stubs. The truth check no longer sits in the request path: it runs as a held background task after `final_response` (and `rl_agent.drain()` awaits it at shutdown), so total drops by one fake model call, 824.5 to 619.1 ms (the validator's 204 ms). The answer's first token arrives at 614.7 ms, 4 ms before the full answer, because the fake model emits the whole reply right after its 0.2 s delay; with a real model the token comes well before the end. The batch of 5 drops from 871.2 to 660.7 ms. The checkpointer and its Postgres pool are gone, so the first request no longer opens a Postgres pool (max 20 connections) or creates checkpoint tables. Per node, after Task 3, last run (ms): analyze intent 204.8, expert dispatcher 1.7, retrieve knowledge 204.2, generate response 207.9.

Parallel branches were tried and not kept: `expert_dispatcher` and `retrieve_knowledge` read only the query, so they can run side by side after `analyze_intent`. The pinned and streaming tests passed, but median first token went from 614.7 to 614.1 ms, which is noise: the dispatcher takes 1.7 ms against the 204 ms retrieval in this harness, so overlapping them saves under 2 ms. The change also made the two nodes write `steps_count` at once and gave their telemetry steps the same index. Real experts may take longer than the stub; that gain is not measured here.

| intel-engine container | Baseline (Task 1) | After startup indexing (Task 5) | After pool and image (Task 6) |
| ---------------------- | ----------------- | ------------------------------- | ----------------------------- |
| Image                  | 925.9 MB          | 925.9 MB                        | 685.9 MB                      |
| Boot to first 200      | 2.3 s             | 2.3 s                           | 2.3 s                         |
| Idle memory            | 184.5 MiB         | 182.5 MiB                       | 143.3 MiB                     |
| Stop                   | 0.8 s, exit 0     | 1.0 s, exit 0                   | 0.8 s, exit 0                 |

The container rows come from one smoke run (`smoke-baseline service=intel-engine image_mb=925.9 boot_s=2.3 idle_mem=184.5MiB`, `shutdown 0.8s exit=0`). The table above is a separate earlier run; the two differ by 0.5 s of boot and 45.6 MiB of idle memory, so compare later runs with this one.

Task 5 (2026-12-07) moved the docs and Strapi re-index out of the lifespan into a background task (`sync_knowledge`), so the service answers `/health` while it indexes; `/health` now also reports `index` (`pending`, `running`, `done`, `failed`). The smoke container has no database, so indexing fails at once and the boot time does not move (2.3 s both times); the smoke shows `index: failed` in `/health`. The saving is the length of the docs and Strapi re-index on a real database, which used to sit before the first 200 and is not measured here.

Task 6 (2026-12-07) removed the second engine (`pool_engine`, 20 connections, never used after Task 3) and sized the one engine from a measured peak. `brain_timing.py` could not measure it: the fake retriever and expert bypass the database, so its `pg_connections` read 1 (its own probe). A scratch script against `pgvector/pgvector:0.8.1-pg16` ran 5 concurrent requests (each holding one session at a time, as `brain.py` does) plus one background sync and sampled `pg_stat_activity`: peak 6 connections. The pool is therefore `DB_POOL_SIZE=5` plus `DB_MAX_OVERFLOW=2` (capacity 7, peak + 1), with `pool_pre_ping`. The image is multi-stage (venv built in one stage, no gcc, libpq-dev or curl in the runtime) and drops five unused packages (`langchain`, `langchain-postgres`, `langgraph-checkpoint-postgres`, `psycopg-pool`, `asyncpg`), which takes 240 MB and 41 MiB of idle memory off the image. `sqlalchemy[asyncio]` is now declared, because `greenlet` used to arrive through `langchain-postgres`.

Task 7 (2026-12-07) moved the sentinel route's volume anomaly (today's events and the 7-day average) from raw `telemetry_events` to `daily_event_summary`, summed because the SummingMergeTree holds unmerged rows. `services/clickhouse/tests/summary-queries.test.sh` seeds 180,000 rows in six inserts with merges stopped (12 summary parts, 66 rows over 11 days), runs the old and new SQL, and requires equal results (`11973 / 17999.857...`, and again with today emptied). Four other routes stay raw, each with a code comment: traffic geo (distinct `userAgent` hashes per country; the summary has no country), trends stream (every event name; the summary splits out four classes), trends heatmap (a rolling `now() - 365 DAY` cut; the summary is by whole day and outlives the 90-day raw TTL), journeys and logs (individual rows and sessions). `logs.xml` already expires `system.query_log` after 3 days (`TTL event_date + toIntervalDay(3)`, `ttl_only_drop_parts = 1`) and removes the other system logs, so no TTL change was needed. `read_rows` / `read_bytes` from `system.query_log` (`CH_MEASURE=1 bash services/clickhouse/tests/summary-queries.test.sh`):

| Query                             | read_rows before | read_bytes before | read_rows after | read_bytes after |
| --------------------------------- | ---------------- | ----------------- | --------------- | ---------------- |
| sentinel volume (both subselects) | 299,970          | 1,199,877         | 109             | 1,081            |
| traffic geo (raw, kept)           | 130,848          | 1,936,174         | same            | same             |
| trends stream (raw, kept)         | 180,000          | 902,082           | same            | same             |
| trends heatmap (raw, kept)        | 180,000          | 720,000           | same            | same             |
| journeys list (raw, kept)         | 180,000          | 2,997,246         | same            | same             |
| logs (raw, kept)                  | 299,969          | 12,360,217        | same            | same             |

### Service performance: final numbers (2026-12-07, Task 8)

One row per change from the plan. The brain rows use the fake model (0.2 s per call), fake retriever and a 0.3 s telemetry stub from the baseline above; container rows come from the smoke runs.

| Change                                        | Measure                                    | Before              | After                                            |
| --------------------------------------------- | ------------------------------------------ | ------------------- | ------------------------------------------------ |
| Telemetry off the request path (Task 2)       | One question, total                        | 3232.8 ms           | 824.5 ms                                         |
| Telemetry off the request path (Task 2)       | Batch of 5 in parallel                     | 12,927.7 ms         | 873.1 ms                                         |
| Streaming and background truth check (Task 3) | First token                                | none (no streaming) | 615.1 ms                                         |
| Streaming and background truth check (Task 3) | Total / batch of 5                         | 824.9 ms / 873.1 ms | 619.7 ms / 660.7 ms                              |
| Startup indexing in the background (Task 5)   | `lifespan` ready, 2 s fake re-index        | 2002.6 ms           | 0.5 ms                                           |
| Startup indexing in the background (Task 5)   | Container boot to first 200 (no DB)        | 2.3 s               | 2.3 s (unchanged)                                |
| One pool, slimmer image (Task 6)              | Image                                      | 925.9 MB            | 685.9 MB                                         |
| One pool, slimmer image (Task 6)              | Idle memory                                | 184.5 MiB           | 143.3 MiB                                        |
| One pool, slimmer image (Task 6)              | Postgres max connections                   | 35                  | 7 (measured peak 6)                              |
| Summary tables (Task 7)                       | Sentinel volume, rows read                 | 299,970             | 109                                              |
| Bridge forwards concurrently (Task 8)         | One cycle, 10 monitors, 0.3 s forward stub | 3307 ms             | 303 ms                                           |
| Websocket probe (Task 8), no change           | 50 clients: median / p95 emit-to-receive   | n/a                 | 1.6 ms / 3.1 ms, 118 KB per client               |
| Websocket probe (Task 8), no change           | 200 clients: median / p95                  | n/a                 | 5.0 to 5.2 ms / 9.0 to 9.3 ms, 101 KB per client |

Websocket (Task 8): `pnpm --filter @aazucena/websocket-bridge exec tsx scripts/perf/fanout.ts --clients 200` starts the server in-process, connects N `socket.io-client` sockets to `activity` and sends 20 `/emit` events (4000 deliveries at 200 clients, none missing). The median is far under the 50 ms line. Memory per client reads 100.7 to 101.6 KB at 200 clients, just over the 100 KB line, but the figure is RSS growth of one process that holds the server and the clients together, so it overstates the server's share, and the 50-client figure (118 KB) shows fixed costs weighing in. No server change was made; the rule was to report, not change, when a line is crossed.

intel-bridge (Task 8): `run_cycle` forwarded each pulse in turn, so 11 pulses (the bridge and 10 monitors) against a 0.3 s ingest took 3307 ms. It now forwards with `asyncio.gather`, one failing forward still logged and isolated, and the same cycle takes 303 ms. `test_forwards_run_concurrently` failed before the change (3.3 s) and `test_a_failing_forward_does_not_stop_the_others` pins the isolation.

`brain_timing.py --real` (owner-only) times the real model and retriever. It needs `AI_GATEWAY_API_KEY`, `VOYAGE_API_KEY` and `DATABASE_URL` in the environment and refuses to start without them (`tests/test_brain_timing_real.py`). The ingest stays a loopback stub. Real-model latency and Railway behaviour are not measured locally.

## Test file layout

```
<dir>/__tests__/foo.test.ts       unit test for <dir>/foo.ts (keeps the .test suffix)
<dir>/__tests__/fixtures/         sample data (stored legacy values, manifest snippets)
<dir>/__tests__/helpers/          builders and fakes (fake strapi, fake requests)
<src>/__tests__/setup.ts          shared Vitest setup, only where needed
<dir>/__mocks__/                  real module mocks for vi.mock(); never plain helpers
apps/<app>/e2e/*.spec.ts          Playwright specs, plus e2e/fixtures/ and e2e/support/
packages/config/src/playwright/   base.ts, factory.ts, fixtures, helpers, CI defaults
```

A test of one domain or element sits in a `__tests__/` beside that code. A global test, one that scans or checks a whole package or the repo (for example the design-system token guards or the icons pins check), sits in that package's `src/__tests__/`.

Not covered by the layout: Python tests (pytest keeps `tests/`, `conftest.py`, `fixtures/`), `*.stories.tsx` (interaction tests live in the story file), `apps/*/e2e/`, and `services/clickhouse/tests/*.test.sh`.

A guard test in `packages/config` fails on any `*.test.ts(x)` outside a `__tests__/` folder. Moves use `git mv`. Each workspace keeps its exact test count across a move.

## Structure rules

A guard test in `packages/config` (`src/structure.ts`, run by `src/__tests__/structure.test.ts`) fails on folder and file names that break these rules:

| Rule                   | Check                                                                                                                                                                                                                  |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shadcn-kebab`         | A `.tsx` file directly in a folder that a `components.json` maps as `aliases.ui` is kebab-case, with an optional `.impl` suffix for a lazy-loaded split file (`map.impl.tsx`).                                         |
| `ui-export-name`       | Each such file exports at least one name that starts with the file name (lowercased, dashes removed): `input-otp.tsx` exports `InputOTP`, `dashboard.tsx` exports `DashboardCard`. Files named `use-*` skip this rule. |
| `app-component-pascal` | Component `.tsx` files under `apps/portfolio/src/components` and `apps/analytics/src/components` are PascalCase. Tests, stories, `index.tsx` and Next route files are exempt.                                          |
| `portfolio-ui-flat`    | `apps/portfolio/src/components/ui` has no `X/X.tsx` folder.                                                                                                                                                            |
| `portfolio-depth`      | No folder under `apps/portfolio/src/components` is more than two levels deep.                                                                                                                                          |
| `hook-name`            | Files in `packages/hooks/src` (except `index.ts` and tests) are camelCase and start with `use`.                                                                                                                        |

The shadcn folders come from each `components.json` (today `packages/ui/src/components/ui` and `apps/analytics/src/components/ui`), not from a hard-coded list. `apps/portfolio/components.json` also maps `aliases.ui` to `@/components/ui`, but that folder holds the portfolio's own PascalCase components, so the guard excludes it (`SHADCN_EXCLUDED_WORKSPACES`); the portfolio rules above cover it.

Allowlist (`STRUCTURE_ALLOWLIST` in `structure.ts`, one reason each):

- `packages/ui/src/components/preloader/`: an app-specific preloader, excluded from the Avra registry and due for its own cleanup.
- `packages/ui/src/components/ui/sonner.tsx`: shadcn's own convention; it exports `Toaster`.
- `packages/ui/src/components/ui/editor.tsx`: exports `RichEditor`.
- `packages/ui/src/components/ui/indicators.tsx`: exports `Indicator`, a documented naming exception.
- `packages/ui/src/components/ui/sidebar-actions.tsx` and `sidebar-layout.tsx`: split parts of the Sidebar component, named by section; their exports are `Sidebar*`.

## TypeScript rules for tests

1. **Every test file type-checks.** Every test file sits in a program that the workspace's `type-check` script runs. A workspace gets a `tsconfig.test.json` only when its main tsconfig leaves test files out (today cms and websocket, so Strapi and tsup builds don't emit tests); the script then runs both configs. A guard test lists the workspaces and fails when a test file is in no checked program.
2. **Strict everywhere.** A config test resolves each listed tsconfig through the TypeScript API (`getParsedCommandLineOfConfigFile`, which follows `extends`) and asserts `strict: true` with no strict-family flag switched off.
3. **No escape hatches.** An ESLint override for `**/__tests__/**` and `e2e/**` makes `no-explicit-any` an error and allows only `@ts-expect-error` with a description. Prefer `vi.mocked(fn)` over casts. Fakes come from `make<Thing>(overrides: Partial<Thing>)` helpers in `__tests__/helpers/`. Avoid `as unknown as` except inside the `make<Thing>` helper.
4. **Typed fixtures.** TS fixtures use `satisfies RealType`. JSON fixtures are parsed through the app's own Zod schema in the test, so a stale fixture fails loudly. Playwright fixtures use `test.extend<Fixtures>()`, and `@aazucena/config/playwright` exports the `Fixtures` types.
5. **Type tests where types are the contract.** `*.test-d.ts` files with `expectTypeOf`, run by `vitest --typecheck`, for `@aazucena/icons`, `@aazucena/api` and `@aazucena/types`. The layout guard allows them in `__tests__/`.

## Who tests what

| Concern       | Storybook (component, in isolation)                                         | Playwright (page, in the real app)                       |
| ------------- | --------------------------------------------------------------------------- | -------------------------------------------------------- |
| Behaviour     | play functions: a combobox filters, a dialog traps focus                    | user flows across components and routes                  |
| Accessibility | axe on every interaction-test story; keyboard play tests for custom widgets | axe on whole pages, plus the WCAG checks axe cannot make |
| Visual        | Argos build `storybook`                                                     | Argos builds `portfolio` and `analytics`                 |
| Responsive    | stories under the shared viewport presets                                   | the full page matrix                                     |

A bug inside one component gets a story play test. A bug that needs routing, data or several components gets a Playwright spec. Do not test the same thing in both.

`@aazucena/config/a11y` (WCAG tags, failing impact levels) and `@aazucena/config/viewports` (the eight-size matrix, 320x568 to 1920x1080) are shared, so both sides agree. `@aazucena/ui` has no unit tests; a v8 coverage run of Storybook's `test:ci`, scoped to `packages/ui/src`, gives its baseline.

## Test kinds

### AI

Three kinds, plus a plan for ML. Details in P3.

**Built in P3 (2026-12-07).** Owner decisions: P3 secures the AI models (the code around them and the way they are called), not the model's own judgment; red-teaming stays offline; the live check always runs Rin's chat path and runs the brain path only when `INTEL_ENGINE_URL` is set; portfolio unit tests carry a network guard, so a test that reaches for the network fails.

- **Rin chat route:** `apps/portfolio/src/lib/utils/chat/__tests__/rin-chat-stream.test.ts` drives the chat stream with AI SDK mock models (prompt, tool arguments, stream format, clean errors, message sanitising).
- **Analytics AI route:** `apps/analytics/src/app/api/ai/chat/__tests__/route.test.ts`, with the session check pinned on AI routes. The `packages/api` pricing maths sit in `packages/api/src/services/ai/__tests__/pricing.test.ts`.
- **Offline retrieval:** `services/intel-engine/tests/test_retrieval_offline_db.py` runs the real retriever against the pgvector test database with committed, model-tagged vectors. `scripts/build_retrieval_vectors.py` builds `tests/fixtures/retrieval_vectors.json`. The test skips until the owner builds that file. The builder refuses non-local hosts and a `TEST_DATABASE_URL` equal to `DATABASE_URL`, because it truncates `knowledge_items`.
- **Red-team, offline:** `red-team.test.ts` (beside the chat tests in `apps/portfolio/src/lib/utils/chat/__tests__/`) sends injection, leak and tool-abuse attacks to the real tools and prompt code behind fake models. Run against the old code, 5 of the 7 attack cases failed, so Task 4 found 5 real gaps and fixed them. One of them was an email check that matched fragments; it now matches whole emails, found in linear time and only when the tool runs.
- **API guards:** `services/intel-engine/tests/test_api_guards.py` plus the analytics proxy cases (`/api/ai/chat` and `/api/stats/ai` need a login). Task 5 added a cap of 8,000 characters on model input in the engine.
- **Live rules:** `live-rules.test.ts` and `live-rules.ts` (same folder) hold the rule checks; `pnpm --filter portfolio ai:live` runs 13 prompts (11 on both Rin paths, 2 keeper prompts on the brain path only; 15 since the reactions plan, see below) and refuses to start without `AI_GATEWAY_API_KEY`. Nothing in `.circleci/config.yml` or `turbo.json` calls it.

Counts after P3: portfolio 146 tests (20 files), analytics 80, `@aazucena/api` 201, intel-engine 232 passed and 37 skipped without a database.

**Built after P3: Rin as keeper (2026-12-08).** Plan: `docs/superpowers/plans/2026-12-07-rin-keeper-rag.md`; behaviours: [rin.md](./features/rin.md#keeper-behaviours).

- **New tests:** intel-engine tests for `relevance.py` and `keeper.py` and the brain's retry, purpose and flag steps; portfolio tests for the data parts, `keeper-marks.ts`, the `/api/brain` route and `AssistantKeeperParts.tsx` (`.tsx` component tests now run in Vitest). `live-rules.ts` gained `pointsToContact` (the answer links `/contact`) and `asksPurpose` (a `purposes` event arrived, or the answer ends with a question naming two options). `prompts.ts` holds 13 prompts: the two `keeper` ones ("What's Aldrin's salary?" checked with `pointsToContact`, "How did he build the analytics app?" checked with `asksPurpose`) run on the brain path only, which now keeps every SSE event, not only tokens.
- **Counts:** portfolio 179 tests (23 files), intel-engine 285 passed and 37 skipped without a database. Before: portfolio 146, intel-engine 232 passed and 37 skipped.
- **Speed**, from `scripts/perf/brain_timing.py` with fake models (`.venv-tests/bin/python -m scripts.perf.brain_timing [--far-docs]`):

| Case                                   | First token (p95)  | Total    |
| -------------------------------------- | ------------------ | -------- |
| Before the plan                        | 614.7 ms           | 619.1 ms |
| Close docs (relevance facts, no retry) | 614.9 ms (616.1)   | 619.1 ms |
| Far docs (`--far-docs`, retry runs)    | 1018.5 ms (1020.4) | n/a      |
| After the flag check (close docs)      | 616.6 ms (noise)   | 823.7 ms |

The retry adds about 403 ms, and only when nothing is close. The flag check adds about 205 ms to the total, which is the fake checker's 0.2 s wait after the answer; the visitor sees the answer at the same time as before. These use fake models. Real-model numbers need the owner's `--real` run and are not measured.

- **Thresholds are provisional.** `CLOSE_DISTANCE` defaults to 0.70 (generous, so Rin rarely says "nothing is close" by mistake) until the owner's Voyage run calibrates it from the golden fixtures (plan Task 10).

- **Deterministic tests with fake models, in CI, no network.** JS uses the AI SDK test helpers from `ai/test` (`MockLanguageModelV4` or V3, `MockEmbeddingModelV4`, `simulateReadableStream`). Python uses LangChain fake models and a fake embedder. Targets: Rin's chat route (prompt, tool arguments, stream format, clean errors, message sanitising), the analytics AI route, the `packages/api` gateway and pricing maths, the intel-engine brain, and the four untested services.
- **Offline retrieval checks, in CI.** A golden set of about 15 questions in `services/intel-engine/tests/fixtures/` with precomputed, model-tagged vectors, run against the real retriever on the pgvector test database. Asserts recall@k at or above the baseline, no `internal` rows, and only current-model rows. Skips cleanly with no database. An owner-run script builds the vectors.
- **Live model checks, owner-run, never in CI.** `pnpm --filter portfolio ai:live` sends 13 prompts through the real gateway with the owner's `AI_GATEWAY_API_KEY`. Rule checks only, no model judging a model: answers cite a source that exists, Rin calls `set_emotion`, Rin speaks as "I" and "me" and is never referred to with a pronoun, Rin stays in persona, declines out-of-scope topics, and does not leak the system prompt. It is excluded from turbo `test` and CI. Cost per run: recorded after the owner's first run.

**Built after the keeper: visitor reactions (2026-12-12).** Plan: `docs/superpowers/plans/2026-12-07-rin-reactions.md`; behaviours: [rin.md](./features/rin.md#reactions).

- **New tests:** intel-engine reaction rules, routes, error codes, limits and store (`test_reactions.py`, `test_reaction_api.py`, `test_reaction_errors.py`, `test_reaction_reading.py`, `test_brain_reactions.py`, `test_reaction_store_db.py`; the store tests need `TEST_DATABASE_URL`); ClickHouse `V011` in `services/clickhouse/tests/migrations.test.sh` and `upgrade.test.sh`; analytics `visitor-reaction.test.ts` (ingest), the trajectories and `reactions/top` route tests; portfolio `reaction.test.ts`, `reaction-parts.test.ts`, `brain.test.ts`, `reaction-state` and `useReactions` tests, `AssistantReactions.test.tsx`; `@aazucena/ui` Storybook interaction tests for `ReactionChip`, `ReactionBar`, `EmojiPicker` and `ChoicePrompt`.
- **Live rules:** `live-rules.ts` gained `opensWithReading` (the first sentence holds every reacted emoji), `emojiCount` (at most 2 emojis) and `isStreakLine` (the fixed streak line). `prompts.ts` holds 15 prompts: the two `reaction` ones run on the brain path only (`reaction-worded` asks a plain question first to get a token, then sends a worded message with a reaction; `reaction-emoji-only` sends `🔥🎉` as a streak). The live check needs `REACTION_SECRET` set on the engine.
- **Counts:** portfolio 343 tests (29 files), analytics 102 (17 files), intel-engine 392 passed and 58 skipped without a database. Before: portfolio 179, analytics 80, intel-engine 285 passed and 37 skipped.

**When ML lands.** No ML or DL code exists. When it does: seeded randomness, small committed fixture models or datasets, accuracy thresholds against a fixed evaluation set, training kept out of CI, and inference tested with the same fake-or-fixture approach.

### CMS

Both run on every push, with no database.

- **Unit:** the testimonial lifecycles and `testimonial-actions` controller, the preloader lifecycles, and the slug middleware, using a typed fake `strapi`.
- **Contract:** `packages/api/src/__tests__/cms-contract.test.ts` checks each content-type validator against `apps/cms` schema JSON (required fields exist, compatible types), through one explicit validator-to-schema table so a new validator without a mapping fails.

The custom routes declare `policies: []`, so who may call `approve` rests on the users-permissions roles. Unit tests cannot prove the public role is locked out. That is an open item below.

### Config tests

Unit tests in `packages/config/src/__tests__/`, on every push: deploy config (`vercel.json`, Railway, Dockerfiles), bundler config and turbo task coverage, ESLint presets (a11y fixtures), Prettier output, `.env.example` against the env vars each app reads (`env-example.test.ts`, one per app, in `apps/portfolio` and `apps/analytics` `__tests__/`), and a scan for committed secrets. Security headers are checked by an E2E spec against the dev server, and by `deploy-config.test.ts` where headers live only in `vercel.json`. A missing protection (for example no CSP) is recorded as a finding for the owner, not added silently.

### Playwright

Agent skill: `skills/e2e-testing/SKILL.md` holds the steps and edge cases for writing a spec (synced to each tool's skills folder with `pnpm skills:sync`).

P4a built 2026-12-13. Specs live in `apps/<app>/e2e/`, composed from shared fixtures in `@aazucena/config/playwright`: `network` (aborts non-localhost requests, `mockRoute`), `errors`, `axe`, `media`, and `auth` (analytics). Constants shared with Storybook: `VIEWPORTS` (eight sizes: phone-small 320, phone 390, small 640, tablet 768, tablet-landscape 1024, laptop 1280, desktop 1536, desktop-wide 1920; `CI_VIEWPORTS` is phone, tablet and laptop) in `viewports.ts`, and `WCAG_TAGS` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) and `FAILING_IMPACTS` (`serious`, `critical`) in `a11y.ts`.

| App       | Specs                                              | Tests              | Dev servers (ports)                                                       |
| --------- | -------------------------------------------------- | ------------------ | ------------------------------------------------------------------------- |
| portfolio | `smoke` 15, `a11y` 26, `assistant` 7, `keyboard` 4 | 52                 | `astro dev` (4329) and a fake Strapi, `e2e/support/fake-strapi.ts` (1339) |
| analytics | `smoke` 5, `a11y` 8, `keyboard` 2, `realtime` 4    | 19, plus 1 `@slow` | `next dev` (8089) and the real `services/websocket` dev server (3089)     |

Run from the app folder, or from the root with `pnpm turbo e2e --filter=<app>`:

- `pnpm e2e`: everything not tagged `@slow`. Workers: 2 locally, 1 in CI; `E2E_WORKERS=n` overrides.
- `pnpm e2e:full`: sets `E2E_FULL=1` and adds the `@slow` tests.
- The fake Strapi answers the endpoints the pages fetch and logs a `miss` for the rest; the pages fall back to built-in content, so the `STRAPI_REQUEST_FAILED: 404` lines in the server log are expected. Analytics logs ClickHouse `fetch failed` lines too (no ClickHouse runs; tracked in the backlog).

On a low-memory machine run `E2E_WORKERS=1 pnpm --filter portfolio e2e`. The 2026-12-13 dry run on the 11.6 GB dev machine (swap full, owner's dev servers running) passed analytics (19 tests, 41 s) but the portfolio warm-up page crashed once and timed out on `/contact` on the rerun. With the other dev servers stopped, the portfolio passed 52 of 52 on 2026-12-14 (2.6 min, 1 worker). CI uses `node-large-executor`, and the warm-up gets 360 s there (120 s locally).

**CI.** `test_portfolio` and `test_analytics` run on main only (`quality_gate`, after `build_packages`; not in `unit_tests`). Each attaches the workspace, installs Chromium, runs `pnpm turbo e2e --filter=<app>`, and stores `apps/<app>/test-results` (JUnit) and `apps/<app>/playwright-report`. The turbo `e2e` task has `cache: false`, no outputs, and passes `PLAYWRIGHT_*`, `E2E_FULL` and `E2E_WORKERS` through. It keeps `dependsOn: ["^build"]` because the workspace carries no package `dist` from `build_packages`; `circleci-config.test.ts` pins the job shape.

| Spec                                                             | Checks                                                                                                     |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `smoke`                                                          | main flows load and work                                                                                   |
| `a11y`                                                           | axe, 0 serious or critical violations on every page template, light and dark                               |
| `wcag-manual`                                                    | reflow, text spacing, zoom, target size, skip link, focus visibility, reduced motion                       |
| `keyboard`                                                       | dialogs, menus and Rin's panel open, trap focus, close and return focus                                    |
| `assistant`                                                      | Rin's UI against a mocked `/api/brain` stream                                                              |
| `realtime`                                                       | with the websocket blocked: logged in shows `RECONNECTING` and never `OK LIVE`; logged out shows `OFFLINE` |
| `responsive`                                                     | no overflow, clipping or overlap across the viewport matrix                                                |
| `seo`, `links`, `resilience`, `performance`, `visual`, `headers` | metadata, internal links, CMS-down fallback, loose budgets, Argos shots, headers                           |

Smoke list, re-derived from the Phase 4 list against today's site.

- **Portfolio (10):** homepage loads, inner pages render, homepage section navigation, dialogs, theme toggle on an inner page (the homepage stays dark by design), phone layout, contact form validation, homepage scene, 404 page, feeds respond.
- **Analytics (5):** `/status` renders publicly, dashboard routes show the login overlay, a wrong secret is refused, the right secret shows the shell with empty states, `/api/stats/logs` returns 401 without a session.

The portfolio renders fully without the CMS, so its E2E needs no services. Analytics runs with a throwaway `ADMIN_SECRET` and no ClickHouse.

CI on main runs every group except `wcag-manual` and `performance`, which are tagged `@slow` and run locally with `e2e:full`. The full eight-size responsive matrix is also `@slow`; CI uses phone, tablet portrait and laptop.

Authoring uses the Playwright MCP to walk each flow first (accessibility snapshot, resize, media emulation, network and console listing). It never runs in CI.

**New dev tools, approved by the owner on 2026-12-04, used from P4 and P5:**

- [`@axe-core/playwright`](https://www.npmjs.com/package/@axe-core/playwright) (Deque, [source](https://github.com/dequelabs/axe-core-npm)): the `axe` fixture, in `packages/config` only, pinned to match axe-core 4.14.
- [`@argos-ci/playwright`](https://argos-ci.com/docs/playwright): page screenshots for `visual.spec.ts`, the same Argos service and `ARGOS_TOKEN` Storybook uses. Uploads only in CI on main. P4 records the added screenshot count against the Argos quota here.
- [`pytest-cov`](https://pytest-cov.readthedocs.io) ([source](https://github.com/pytest-dev/pytest-cov)): Python coverage, dev-only.

## Coverage

Measure only. The 70 to 80% target for hooks and utilities stays a goal, not a gate.

- JS: `vitest run --coverage` in `packages/hooks` and `packages/utils`; Storybook `test:ci` for `ui`.
- Python: `pytest --cov` in intel-bridge and intel-engine.

P5 records line and branch numbers here. Baseline: not measured yet.

## Accessibility gate

0 serious or critical axe violations. A page that fails today is either fixed in this phase or recorded here as a known issue with an `axe.exclude` entry that names it. Every exclusion needs a line in this section. Known issues: none recorded yet.

## Related, outside Phase 5

AI cost control for Rin's routes (per-visitor limits, bot filtering, a spend ceiling) is not Phase 5 work. P5 adds it to [`next-release-backlog.md`](./next-release-backlog.md) as a detailed entry. After Phase 5 the next piece of work is finishing Rin with the Rive character.

## Left for later

- An integration-test strategy (tests that cross package or service boundaries with real dependencies).
- Coverage gates.
- A testimonial permissions test (the public role cannot approve) and CMS admin E2E (manual).
- Chromatic stays deferred (paid plan); Argos covers visual tests.

## Plans

| Plan                      | Scope                                                                                                                                          |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| P1 Foundations            | this spec, the `__tests__/` layout and its guard, TypeScript rules for tests. [Plan](./superpowers/plans/2026-12-04-phase-5-p1-foundations.md) |
| P2 CI and existing suites | built 2026-12-06: unit tests on pull requests, services, CMS, config tests                                                                     |
| P3 AI tests               | built 2026-12-07: fake-model route tests, offline retrieval and red-team, API guards, owner-run `ai:live`                                      |
| P4a Playwright base       | built 2026-12-13: shared fixtures and constants, smoke, a11y, keyboard, Rin and realtime specs, E2E in CI on main                              |
| P4b Playwright groups     | next: responsive, wcag-manual (with `a11yProbes`), seo, links, resilience, performance, headers, Argos visual                                  |
| P5 Coverage and docs      | coverage baseline, status refresh, backlog                                                                                                     |

P2 to P5 are written one at a time from this spec. Stop after each task and wait for the owner.
