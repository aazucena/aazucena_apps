# Service performance: design

> Approved by the owner on 2026-12-06. The implementation plan follows in `docs/superpowers/plans/`.

## Context

P2 recorded a local baseline for the services (Task 13):

| Service      | Image  | Boot  | Idle memory |
| ------------ | ------ | ----- | ----------- |
| websocket    | 165 MB | 0.7 s | 17 MiB      |
| intel-bridge | 216 MB | 0.7 s | 48 MiB      |
| intel-engine | 926 MB | 1.8 s | 139–172 MiB |

The owner wants the four services (intel-engine, intel-bridge, ClickHouse, websocket) improved on all four goals: Rin's response time, hosting cost and memory, startup and deploys, and realtime throughput. The rule is measure first, then optimize.

**Rin in production uses `/api/brain`** (owner, 2026-12-06): `PUBLIC_USE_BRAIN_ENDPOINT` is set, so `useAssistantChat.ts:42` routes to the LangGraph brain.

## What the code does today (recon, 2026-12-06)

- **The brain runs four steps in order and streams none of the answer** (`services/intel-engine/app/core/brain.py:285-292`): intent model call → expert dispatcher → retrieval (one Voyage/gateway embedding and a pgvector query) → generate model call → validator model call. The SSE stream sends only step names; the answer arrives as one `final_response` block (`:609`), and the portfolio writes it as one text delta (`apps/portfolio/src/pages/api/brain.ts:144`). The visitor sees nothing until all of it finishes. The portfolio's timeout is 90 s (`brain.ts:71`).
- **The validator's verdict is never used.** `node_validator` (`brain.py:537`) records VALID or INVALID in telemetry; the graph goes straight to END, and the answer is returned either way.
- **Blocking telemetry on the event loop:** each step calls `rl_agent._send_ai_event` and `_send_step`, synchronous `requests.post` with a 10 s timeout (`rl_agent.py:58`). That's about 7 blocking calls per request inside async handlers, so they stall other requests. The startup heartbeat (`main.py:31`) is also synchronous.
- **Prompts:** `_get_prompt` may hit the LangSmith hub per call (`brain.py:263`), with `Client(cache=True)`.
- **Connection pools:** the SQLAlchemy engine (`database.py:18`, 5 connections plus 10 overflow) serves retrieval and indexing. `pool_engine` (`database.py:23`, 20 connections) is never used. The psycopg `AsyncConnectionPool(max_size=20, min_size=4)` (`brain.py:268`) opens on the first brain call. That's up to 35 connections at peak.
- **Startup** (`main.py:38-76`): pgvector init, Strapi schema reflection, prompt seeding, then a full docs re-index and a Strapi re-index, all before the app serves.
- **Image:** single-stage `python:3.13-slim` that installs gcc and libpq-dev (unneeded with `psycopg[binary]`). No torch; the weight comes from langchain-community and langchain-classic, openai and tiktoken, tokenizers with huggingface-hub, pillow, pypdf and clickhouse-connect.
- **No caching** of embeddings or retrieval results; no pgvector ANN index found in the app code (check the migrations).
- **intel-bridge:** monitors are checked concurrently, but forwarding is sequential (`checks.py:220`). One reused `httpx.AsyncClient`. Light image.
- **websocket:** multi-stage alpine image, non-root, in-memory adapter (one instance), Socket.IO defaults, small per-connection state. Already lean.
- **ClickHouse:** 1.5 GB server cap; the ingest client already uses `async_insert`. Five analytics queries read raw `telemetry_events` instead of the summary views (`V002`, `V004`). No query-log or part-log TTL found yet (check `logs.xml`).
- **No load or timing tool** exists. Timing data today: per-step latency events in ClickHouse and LangSmith traces.

## Goals

1. **Rin's response time:** the first word reaches the visitor as soon as the generate step starts producing; the time between "send" and the first word shrinks measurably; no other visitor waits on one visitor's telemetry.
2. **Cost and memory:** fewer idle Postgres connections, smaller intel-engine image and idle memory, cheaper dashboard queries.
3. **Startup and deploys:** intel-engine serves `/health` and queries without waiting for a full re-index; smaller images build and pull faster.
4. **Realtime throughput:** measured for websocket and ClickHouse ingest; changed only if the numbers show a need.

## Non-goals

- No change to what Rin says: same prompts, same retrieval, same visibility filter, same persona rules. Output with mocked models must match before and after.
- No new hosting platform (Modal stays a held backlog item), no horizontal scaling (no Redis adapter for websocket now).
- No real-model load runs in CI.

## Anti-goals (a failure even if it works)

- Rin gets faster but less grounded (for example, dropping retrieval or the expert context).
- The truth check is silently deleted. The owner chose to keep it as a record.
- An "optimization" without a before/after number.
- A new tool added without the owner seeing it first (links and rationale).

## Approaches considered

| Approach                                       | Trade-off                                                                                   | Decision                       |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------ |
| **A. Measure, then change in order of impact** | Slower start, but every change carries before/after proof, and there's no new tool          | **Chosen** (owner, 2026-12-06) |
| B. Quick wins first, measure later             | Faster first gains; no "before" numbers for the biggest changes                             | Rejected                       |
| C. Load-testing tool first (k6/Locust)         | Most thorough; a new tool and paid real-model runs, more than a one-visitor portfolio needs | Rejected                       |

## Decisions (owner, 2026-12-06)

- **Focus:** the `/api/brain` pipeline.
- **Truth check:** runs after the answer, as a record. The answer streams to the visitor immediately. The validator still runs and its verdict still goes to analytics, so INVALID answers can be reviewed; it is off the visitor's wait.
- **Order:** measure first, then changes in impact order, each with before/after numbers.

## Design

### Part 1: Measurement (first, before any change)

- **`services/intel-engine/scripts/perf/brain_timing.py`:** drives `/brain/think` against a local engine started with **fake models** (LangChain `GenericFakeChatModel` or `FakeListChatModel` with a fixed per-call delay, and a fake embedder returning fixed vectors), the pgvector test database and the fixtures the tests already use.
  - Records over N runs (median and p95): time to the first SSE event, time to the first answer token, total time, per-step time, and the number of open Postgres connections (`pg_stat_activity`) during and after the run.
  - It also runs a concurrency probe (e.g. 5 parallel requests), so the cost of blocking calls on the event loop shows up as queueing.
  - It uses `httpx`, which is already a dependency. No new tool.
  - Output: a JSON file plus a printed table. The fake delays make runs repeatable and free.
- **Startup and image:** reuse `scripts/ci/service-health-smoke.sh` (image size, boot to `/health`, idle memory, stop time).
- **ClickHouse:** `EXPLAIN` and `system.query_log` read rows and bytes for the five dashboard queries, run against a local ClickHouse with the existing test data.
- **websocket:** a small Node script (the existing `socket.io-client` dev dependency) opens N connections and measures emit-to-receive latency and memory per connection. Run once; changes only if the numbers show a problem.
- **Baseline table** in `docs/phase-5-testing.md` (beside the P2 baseline), updated after each change.

### Part 2: Changes, in impact order

1. **Rin's brain (response time):**
   - **Stream the answer:** the engine emits `token` SSE events from the generate step (LangGraph `astream_events` `on_chat_model_stream` for that node only, so intent and validator tokens never leak). `final_response` still closes the stream with the full text and `trajectory_id`.
   - **Truth check in the background:** the graph ends after generate; the validator runs as a background task after the stream closes and sends its verdict to analytics as before.
   - **Non-blocking telemetry:** `rl_agent` sends move to a fire-and-forget async path (a shared `httpx.AsyncClient` with a short timeout, or `asyncio.to_thread` if the sync client must stay). Failures are logged and dropped, never raised into the request.
   - **Prompts:** loaded once at startup or cached in memory with a TTL, so no request waits on the LangSmith hub.
   - **Portfolio `brain.ts`:** forwards `token` events as text deltas, so the AI SDK UI streams; keeps the 90 s timeout. No fallback to `/api/chat` exists today (`useAssistantChat.ts:44-47` picks the endpoint once); failure behaviour is decided under "Owner decisions" below. The checkpointer is removed in this step (see "Owner decisions").
   - Whether the intent and expert steps can run in parallel with retrieval is measured, not assumed. The builder runs them in parallel only if the outputs stay identical with mocked models.
2. **intel-engine startup:** re-indexing moves out of the startup path into a background task started after the app is serving (or one owner-triggered route or script). `/health` reports ready once the database is reachable. The log says whether the index is current or still running.
3. **Connections and image (cost):**
   - Delete `pool_engine` and (with the checkpointer) the psycopg pool.
   - Size the remaining SQLAlchemy engine from the measured peak, and check Railway Postgres's connection limit.
   - **Image:** multi-stage build (build deps in a builder stage, only the venv in the runtime stage), drop gcc and libpq-dev, and remove unused LangChain extras or packages only where `pip show`/imports prove they're unused. The intel-engine tests must still pass.
4. **ClickHouse (cost):** move the five raw-event dashboard queries onto the existing summary views wherever the views hold the same data. Add query-log and part-log TTLs if they're missing. Check each changed query returns the same result on the test data.
5. **intel-bridge and websocket:** forward pulses concurrently in intel-bridge if the measured forward time matters. websocket changes only if Part 1 shows a problem.

### Owner decisions (after the builder check, 2026-12-06)

- **Failure while streaming:**
  - **If the brain fails before any token arrives:** `useAssistantChat` retries that message once on `/api/chat`, so the visitor still gets an answer.
  - **If it fails partway through:** keep the words already shown and add a short message, such as "Rin lost the thread — try again", with a retry. Never duplicate or replace shown text.
  - **Tests:** portfolio unit tests, for example a mocked `fetch` that fails before the first token and another that fails mid-stream.
- **Checkpointer removed:** the graph compiles without `AsyncPostgresSaver`, and the psycopg `AsyncConnectionPool` (`brain.py:268`) goes with it. Rin's answers don't change, because no session id is ever sent. Multi-turn memory, if wanted later, is its own designed feature. Pool sizing then covers only the SQLAlchemy engine.

### Settled after the builder check

- **The validator's place in the trajectory:** only the analytics trajectories page reads `is_valid` (`apps/analytics/src/app/(dashboard)/ai/trajectories/page.tsx:46,120`), to colour a failed check per step. A `VALIDATE_OUTPUT` step that arrives after `final_response` still shows. No view or query counts steps per trajectory. The pinned test's expected order is the old order without the validator, with the validator step recorded afterwards.
- **Losing a background event (builder's call):** on shutdown the engine drains pending background tasks (validator and telemetry) for up to about 5 s; `exec uvicorn` now forwards SIGTERM. Beyond that, losing an occasional event during a redeploy is acceptable. No retries or queue.
- **Prompt freshness (builder's call):** prompts are cached in memory with a 5-minute TTL, not loaded once. An edit in the LangSmith hub applies within 5 minutes and no request waits on the hub. Cold start falls back to the built-in prompt if the hub is unreachable, as today.
- **`rl_agent` lives at `app/core/rl_agent.py`.**

### Constraints

- **Local machine memory limits:** single-service Docker runs, `--concurrency=2`, never touch the running `aazucena-*` containers.
- **Tests:** offline, fake models only. A real-model timing run is owner-triggered, once, at the end, with the owner's key from the environment.
- **Repo rules:** commits local, one concern each, emoji-first, no AI attribution; production steps (Railway pool settings, deploys) go in the merge runbook for the owner.
- **New tools:** none planned. If one becomes necessary, introduce it with official links and wait for the owner.
- **Rin's output must be identical** before and after each change with mocked models. A test pins this.

### Left to the builder

- Fake-model delay values, run counts, the concurrency level, and the JSON output shape.
- Pool sizes, from the measured numbers.
- Which LangChain extras are safe to drop (prove each with imports and tests).
- Background-task mechanism details (FastAPI lifespan task, `BackgroundTasks`, or `asyncio.create_task` with a held reference).

## Verification

- **Before/after numbers** for every change, recorded in the baseline table: time to first token and total (median and p95), concurrency queueing, Postgres connections, image size, boot time, idle memory, ClickHouse rows read.
- **Behaviour unchanged:**
  - a mocked-model test shows the same final answer and step order before and after;
  - the validator verdict still reaches analytics;
  - a failure before or during the stream behaves as decided under "Owner decisions".
- **Suites:** intel-engine pytest and portfolio tests pass; `service-health-smoke.sh intel-engine` passes with the new image; CircleCI config validates.
- **Owner, at the end:** one real-model timing run, plus a check after deploy that Rin's first word appears quickly on aazucena.com.
