# Service Performance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking. **Owner rule: stop after each task, report, and wait for the owner's go.**

**Goal:** Rin's first word reaches the visitor sooner, and intel-engine boots faster and holds fewer connections and less memory. Every change carries before/after numbers.

**Architecture:**

- **Task 1** builds an offline timing harness (fake models, a slow telemetry stub) and pins Rin's output.
- **Tasks 2–4** remove the blocking work from the brain, then stream the answer end to end.
- **Tasks 5–6** fix startup and cost.
- **Task 7** fixes ClickHouse.
- **Task 8** probes websocket and intel-bridge, then records the final baseline.

**Tech Stack:** Python 3.13, FastAPI, LangGraph, sse-starlette, httpx, pytest (intel-engine); Astro API routes, AI SDK 7 `createUIMessageStream`, Vitest (portfolio); ClickHouse 26.8; Socket.IO.

**Spec:** `docs/superpowers/specs/2026-12-06-service-performance-design.md`

## Global Constraints

- **Rin's output doesn't change:** same prompts, retrieval, visibility filter and persona. With fake models, the final answer must equal the pinned answer from Task 1.
- **Truth check:** stays, runs after the answer, and its verdict still reaches analytics (`VALIDATE_OUTPUT` step with `is_valid`).
- **Every optimization records a before/after number** in the baseline table in `docs/phase-5-testing.md`.
- **No new tools or dependencies.** Use `httpx` (already a dependency), LangChain fake models, and `socket.io-client` (already a websocket dev dependency).
- **Tests run offline:** no real model, embedding or ingest call. A real-model timing run is owner-only, at the end.
- **Machine memory limits:**
  - single-workspace commands;
  - `--concurrency=2` for any turbo run;
  - one Docker service at a time;
  - never touch the `aazucena-*` containers;
  - intel-engine tests run with `services/intel-engine/.venv-tests/bin/pytest`, and neither `.venv` nor `.venv-tests` is ever recreated.
- **Git:** commits local, one concern each, emoji-first subject under 100 characters, no AI attribution, explicit `git add <path>`. Never push, never stage `apps/cms/src/extensions/documentation/documentation/1.0.0/full_documentation.json`.
- **Production steps** (Railway, deploys) go in the backlog's merge runbook for the owner.

## Review Focus

1. **Token leaks:** intent or validator tokens must never reach the visitor. Only the `generate_response` node streams (test in Task 3).
2. **SSE line framing:** a token containing a newline must survive the engine → portfolio hop intact (`token` data is JSON-encoded; tests in Tasks 3 and 4).
3. **Failure before the first token:** the visitor still gets an answer from `/api/chat`, once, with no duplicated text (Task 4).
4. **A slow or down telemetry ingest** must not slow or break a brain request (Task 2's stub run).
5. **Shutdown while the background check is pending:** the verdict is sent if it finishes within about 5 s, and the stop stays under the smoke budget (Task 3, plus Task 6's smoke run).

---

### Task 1: Timing harness and pinned output

**Files:**

- Create: `services/intel-engine/scripts/perf/__init__.py` (empty), `services/intel-engine/scripts/perf/fakes.py`, `services/intel-engine/scripts/perf/brain_timing.py`
- Create: `services/intel-engine/tests/test_brain_pinned.py`
- Modify: `docs/phase-5-testing.md` (a "Service performance" baseline table under the P2 baseline)

**Interfaces:**

- **Produces, in `scripts/perf/fakes.py`:**
  - `make_fake_llm(delay_s: float = 0.2) -> BaseChatModel`: a LangChain `GenericFakeChatModel` returning fixed messages per call, in order: intent text, answer text `"PINNED ANSWER: grounded reply."`, validator text `"VALID"`. It supports `bind()` and streams the answer as several chunks.
  - `install_fakes(brain, retriever, delay_s: float) -> None`: sets `brain.llm` to the fake model, `retriever.find_relevant_docs` to an async fake returning two fixed docs after `delay_s`, and `_get_prompt` to return the built-in fallback prompt.
  - `start_slow_ingest(delay_s: float) -> tuple[str, Callable[[], None]]`: a local HTTP server in a thread that answers every POST after `delay_s`. Returns its URL and a stop function.
- **Produces, in `brain_timing.py`:** CLI `python -m scripts.perf.brain_timing --runs 10 --concurrency 5 --out perf/brain.json`. It points `rl_agent.ingest_url` at the slow stub (default 0.3 s), drives `POST /brain/think` through `httpx.AsyncClient(transport=ASGITransport(app))`, and records for each run:
  - `first_event_ms`, `first_token_ms` (null until Task 3), `total_ms`, `per_node_ms`;
  - median and p95 over the runs;
  - `concurrent_total_ms` for the parallel batch;
  - `pg_connections`, read from `pg_stat_activity` when `TEST_DATABASE_URL` is set, otherwise null.

  It prints a table and writes the JSON.

- [ ] **Step 1: Write the pinned-output test** in `tests/test_brain_pinned.py`, using `install_fakes(..., delay_s=0)` and draining `brain.process_query("what do you build?")`:
  - `test_final_answer_is_pinned`: the `final_response` data JSON has `response == "PINNED ANSWER: grounded reply."`.
  - `test_node_order_is_pinned`: the `node_start` events equal `["ANALYZE INTENT", "EXPERT DISPATCHER", "RETRIEVE KNOWLEDGE", "GENERATE RESPONSE", "VALIDATE RESPONSE"]`. Task 3 changes this expectation by dropping the last entry.
  - `test_validator_verdict_reaches_telemetry`: with `rl_agent._send_step` recorded, one call has action `"VALIDATE_OUTPUT"` and `is_valid` True.

  Monkeypatch `brain._compiled_graph = None` and stub `brain.setup` to compile with an in-memory checkpointer (`MemorySaver`), so no Postgres is needed.

- [ ] **Step 2:** Run `services/intel-engine/.venv-tests/bin/pytest tests/test_brain_pinned.py -q` from `services/intel-engine`. Expected: FAIL (no `scripts.perf.fakes` module yet).
- [ ] **Step 3:** Implement `fakes.py` and `brain_timing.py` per the interfaces.
- [ ] **Step 4:** Run the test. Expected: 3 passed. Then run the full suite: `pytest -q` passes, with 188 or more passing.
- [ ] **Step 5: Record the baseline.**
  - Run `python -m scripts.perf.brain_timing --runs 10 --concurrency 5` (from `services/intel-engine`, with `.venv-tests/bin/python`).
  - Run `bash scripts/ci/service-health-smoke.sh intel-engine` from the repo root.
  - Write both into the new table: median and p95 of first event, first token and total; concurrent total; image size; boot time; idle memory; stop time. Note "fake model 0.2 s per call, ingest stub 0.3 s".
- [ ] **Step 6: Commits:**
  - `✅ test(intel-engine): pin Rin's brain output with fake models`;
  - `⏱️ perf(intel-engine): add an offline brain timing harness`;
  - `📝 docs(perf): record the service performance baseline`.

### Task 2: Non-blocking telemetry and cached prompts

**Files:**

- Modify: `services/intel-engine/app/core/rl_agent.py`, `services/intel-engine/app/core/brain.py` (`_get_prompt`), `services/intel-engine/main.py` (heartbeat)
- Create: `services/intel-engine/tests/test_telemetry_nonblocking.py`, `services/intel-engine/tests/test_prompt_cache.py`

**Interfaces:**

- **Produces, in `rl_agent.py`:**
  - `RLAgent._send_ai_event(...)` and `RLAgent._send_step(...)` keep their exact signatures and payloads, but return at once: they schedule the POST on a shared `httpx.AsyncClient(timeout=2.0)` through `asyncio.get_running_loop().create_task(...)`. Each pending task is held in `self._pending: set[asyncio.Task]` and removed when done. With no running loop, they fall back to a thread.
  - `async RLAgent.drain(timeout_s: float = 5.0) -> None`: awaits the pending sends up to the timeout, then cancels what's left.
  - `async RLAgent.aclose() -> None`: closes the client.
  - Failures are logged with `print` and never raised.
- **Produces, in `brain.py`:** `_get_prompt` caches each name in `self._prompt_cache: dict[str, tuple[float, ChatPromptTemplate]]` for `PROMPT_TTL_S = 300`. On a hub error it returns the cached copy, or the built-in fallback when nothing is cached.

- [ ] **Step 1: Write the tests.**
  - `test_send_step_returns_before_ingest_answers`: with the Task 1 slow stub at 1.0 s, `_send_step(...)` returns in under 50 ms, and after `await rl_agent.drain()` the stub received 1 POST with the same JSON payload as before.
  - `test_ingest_down_never_raises`: with the ingest URL pointing at a closed port, `_send_ai_event(...)` raises nothing and `drain()` completes.
  - `test_prompt_fetched_once_within_ttl`: with a counting fake LangSmith client, two `_get_prompt("x", "fallback")` calls make 1 hub call. After advancing the cache clock by 301 s, a third call makes a second hub call.
  - `test_prompt_hub_error_uses_fallback`: a raising client returns the fallback template.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement** per the interfaces. In `main.py`:
  - the heartbeat `requests.post` becomes an `httpx.AsyncClient` call;
  - the lifespan cleanup awaits `rl_agent.drain()` and then `rl_agent.aclose()`.
- [ ] **Step 4:** Run `pytest -q`. Expected: the full suite passes, including `test_brain_pinned.py` unchanged.
- [ ] **Step 5:** Re-run `brain_timing.py` and record median `total_ms` and `concurrent_total_ms` against Task 1. Expected: total drops by roughly the stubbed ingest delays (about 7 × 0.3 s).
- [ ] **Step 6: Commits:**
  - `⚡ perf(intel-engine): send telemetry without blocking the event loop`;
  - `⚡ perf(intel-engine): cache prompts for five minutes`;
  - `📝 docs(perf): record the non-blocking telemetry numbers`.

### Task 3: Stream the answer, check it in the background, drop the checkpointer

**Files:**

- Modify: `services/intel-engine/app/core/brain.py` (`setup`, `get_graph`, `process_query`, `node_validator`)
- Modify: `services/intel-engine/tests/test_brain_pinned.py`
- Create: `services/intel-engine/tests/test_brain_streaming.py`

**Interfaces:**

- **Consumes:** `rl_agent.drain` (Task 2) and `install_fakes` (Task 1).
- **Produces:**
  - **The SSE contract of `POST /brain/think`:**
    - `node_start` events for the four graph nodes;
    - then `token` events whose `data` is `json.dumps(<chunk text>)`, from `generate_response` only;
    - then `final_response`, unchanged: `{trajectory_id, intent, response}`;
    - then `status: COMPLETED`.
  - **The graph:** `analyze_intent → expert_dispatcher → retrieve_knowledge → generate_response → END`. It's compiled with no checkpointer: `setup()`, `self.pool` and `AsyncPostgresSaver` are removed, and the `thread_id` config is dropped. `session_id` stays as the telemetry id.
  - **`IntelBrain.run_validator(state: AgentState) -> None`:** the old `node_validator` body. `process_query` schedules it after `final_response` with `asyncio.create_task`, held in `rl_agent._pending` (or a brain-level set that `drain` also awaits), so shutdown drains it.

- [ ] **Step 1: Write the tests.**
  - `test_tokens_stream_before_final_response`: with fakes, at least 2 `token` events arrive, all before `final_response`, and `"".join(json.loads(d) for d in tokens) == "PINNED ANSWER: grounded reply."`.
  - `test_only_generate_node_streams`: no `token` data contains the fake intent text or `"VALID"`.
  - `test_token_with_newline_survives`: with the fake answer set to `"line one\nline two"`, the joined decoded tokens equal it exactly.
  - `test_validator_runs_after_the_answer`: `VALIDATE_OUTPUT` is recorded after `final_response` is yielded (once `drain()` is awaited), with `is_valid` True.
  - `test_no_postgres_checkpointer`: `brain.get_graph()` compiles with no database. The test runs with `DATABASE_URL` pointing at a closed port and must not raise.
  - Update `test_node_order_is_pinned`: the expected list drops `"VALIDATE RESPONSE"`. `test_final_answer_is_pinned` stays as it is.
- [ ] **Step 2:** Run `pytest tests/test_brain_streaming.py tests/test_brain_pinned.py -q`. Expected: the new tests FAIL.
- [ ] **Step 3: Implement.** Token streaming uses `astream_events` `on_chat_model_stream` events whose `metadata["langgraph_node"] == "generate_response"`. Check the event and metadata names against the installed `langgraph` and `langchain-core` versions in `.venv-tests` before writing.
- [ ] **Step 4:** Run `pytest -q`. Expected: the full suite passes.
- [ ] **Step 5:** Re-run `brain_timing.py`. Record `first_token_ms` (now set) and `total_ms`. Expected: the first token arrives before the validator's model delay would have ended, and total drops by one fake model call.
- [ ] **Step 5b: Measure the parallel option (the spec requires it).**
  - From `per_node_ms`, check whether `expert_dispatcher` and `retrieve_knowledge` both depend only on the query and the intent. Read each node's inputs in `brain.py`.
  - If they do, try running them as parallel branches that join at `generate_response`.
  - Keep the change only if `test_brain_pinned.py` and `test_brain_streaming.py` pass unchanged and median `first_token_ms` drops. Otherwise revert and record "not parallel: <reason>" in the report.
- [ ] **Step 6: Commits:**
  - `⚡ perf(intel-engine): stream Rin's answer and run the truth check afterwards`;
  - `🔥 refactor(intel-engine): remove the unused LangGraph checkpointer and its pool`;
  - `📝 docs(perf): record the streaming numbers`.

### Task 4: Portfolio streams tokens and falls back to chat before the first token

**Files:**

- Create: `apps/portfolio/src/lib/utils/chat/rin-chat-stream.ts`
- Modify: `apps/portfolio/src/pages/api/chat.ts`, `apps/portfolio/src/pages/api/brain.ts`, `apps/portfolio/src/components/assistant/useAssistantChat.ts` (the stale "falls back" comment only)
- Create: `apps/portfolio/src/pages/api/__tests__/brain.test.ts`

**Interfaces:**

- **Produces, in `rin-chat-stream.ts`:** `createRinChatStream(input: { messages: UIMessage[]; pathname?: string }): Promise<StreamTextResult<...>>`. It's the body of today's `chat.ts` POST from context loading through `streamText(...)`, moved unchanged. `chat.ts` becomes `return (await createRinChatStream(body)).toUIMessageStreamResponse()`, with the same validation and errors as today.
- **`brain.ts` behaviour:**
  - **Engine unreachable or not ok:** return `(await createRinChatStream(body)).toUIMessageStreamResponse()` instead of a 502.
  - **`token` event:** on the first one, write `text-start`; on each, write `text-delta` with `JSON.parse(data)`. Set `textStarted = true`.
  - **`final_response`:** if no text has started, write the response as one delta, as today. Otherwise write `text-end` and ignore the duplicate text.
  - **Error before any text** (an `ERROR:` status, a stream end with no `final_response`, or a reader throw): `writer.merge(rinChat.toUIMessageStream({ sendStart: false }))` with `rinChat = await createRinChatStream(body)`. Check the merge and `sendStart` option names in `node_modules/ai/docs` before writing.
  - **Error after text started:** write `text-end`, then `{ type: "error", errorText: "Rin lost the thread — try again." }`. No fallback, and no change to text already shown.

- [ ] **Step 1: Write `brain.test.ts`**, with `fetch` mocked to return scripted SSE and `createRinChatStream` mocked to stream `"chat answer"`:
  - `streams token events as text deltas`: the parsed UI stream's text deltas are `["PINNED ", "ANSWER"]` in order.
  - `decodes a token containing a newline`: data `"\"a\\nb\""` gives the delta `"a\nb"`.
  - `ignores final_response text after tokens`: the full text equals the joined tokens, with no duplicate.
  - `falls back to chat when the engine is unreachable`: `fetch` rejects, and the response text is `"chat answer"`.
  - `falls back to chat on an error before the first token`: the SSE has `node_start` then `status: ERROR: boom`; the text is `"chat answer"` and `createRinChatStream` was called once.
  - `keeps text and adds the message on an error after tokens`: the text is `"PINNED "`, and there's one error part, `"Rin lost the thread — try again."`.
  - The existing `chat.test.ts` still passes unchanged.
- [ ] **Step 2:** Run `pnpm --filter portfolio test`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement per the interfaces. Fix the comment in `useAssistantChat.ts:42-43` to describe the server-side fallback.
- [ ] **Step 4:** Run `pnpm --filter portfolio test` and `pnpm --filter portfolio type-check`. Expected: all pass, 0 errors.
- [ ] **Step 5: Commits:**
  - `♻️ refactor(portfolio): share Rin's chat stream between the chat and brain routes`;
  - `⚡ perf(portfolio): stream Rin's brain answer and fall back to chat before the first word`.

### Task 5: intel-engine serves before it re-indexes

**Files:**

- Modify: `services/intel-engine/main.py` (lifespan), `services/intel-engine/app/api/` (the `/health` handler, wherever it lives)
- Create: `services/intel-engine/tests/test_startup_indexing.py`

**Interfaces:**

- **Produces:**
  - **Lifespan:** steps 1–3 (vector store init, schema reflection, prompt sync) stay before `yield`. Steps 4–5 (docs and Strapi re-index) move into `async def sync_knowledge() -> None`, started with `asyncio.create_task` after those steps and held in `app.state.index_task`. The lifespan cleanup cancels it.
  - **Module-level `INDEX_STATE: dict`:** `{"status": "pending" | "running" | "done" | "failed", "finished_at": str | None}`.
  - **`/health`:** its JSON gains `"index": INDEX_STATE["status"]`. The status code doesn't change, because `/health` reports the process, not the index.

- [ ] **Step 1: Write the tests**, with `asgi_lifespan`-free startup: call the lifespan context directly, with the indexer methods patched to `AsyncMock`.
  - `test_lifespan_yields_before_indexing_finishes`: with `index_docs_folder` patched to wait on an `asyncio.Event`, the lifespan reaches `yield` while the event is unset.
  - `test_index_state_reports_done`: after the event is set and the task awaited, `INDEX_STATE["status"] == "done"`.
  - `test_index_failure_is_reported_not_raised`: a raising indexer gives `"failed"`, and the lifespan doesn't raise.
  - `test_health_reports_index_status`: `GET /health` JSON has `index` set to one of the four values.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. Keep the existing log lines and the "a failed step never skips the next" behaviour inside `sync_knowledge`. Also update `openapi.json` if the `/health` schema changes (`test_openapi.py` says how).
- [ ] **Step 4:** Run `pytest -q`. Expected: passes.
- [ ] **Step 5:** Run `bash scripts/ci/service-health-smoke.sh intel-engine` and record the boot time against Task 1.
- [ ] **Step 6: Commits:**
  - `⚡ perf(intel-engine): re-index knowledge after the service is up`;
  - `📝 docs(perf): record the startup numbers`.

### Task 6: Fewer connections and a smaller image

**Files:**

- Modify: `services/intel-engine/app/core/database.py`, `services/intel-engine/Dockerfile`
- Modify (only if proven unused): `services/intel-engine/requirements.in`, then the `uv pip compile` output `requirements.txt` (follow the README's compile command)
- Create: `services/intel-engine/tests/test_database_pool.py`

**Interfaces:**

- **Produces:**
  - `pool_engine` is removed.
  - The single SQLAlchemy engine takes `pool_size` and `max_overflow` from env `DB_POOL_SIZE` (default 3) and `DB_MAX_OVERFLOW` (default 2), with `pool_pre_ping=True`.
  - The defaults come from Task 1's measured peak: set them to at least the peak plus one, and record the reason in a comment.

- [ ] **Step 1: Write the tests.**
  - `test_one_engine_only`: `app.core.database` has no attribute `pool_engine`.
  - `test_pool_size_from_env`: with `DB_POOL_SIZE=4`, after a reload `engine.pool.size() == 4`.
  - `test_no_code_uses_pool_engine`: a grep across `app/` and `main.py` finds no `pool_engine`.
- [ ] **Step 2:** Run them. Expected: FAIL. Then implement the database change and run `pytest -q`. Expected: passes.
- [ ] **Step 3: The Dockerfile.**
  - Make it multi-stage: the builder stage `python:3.13-slim` creates `/opt/venv` and installs `requirements.txt`; the runtime stage `python:3.13-slim` copies only `/opt/venv` and the app.
  - No gcc or libpq-dev in the runtime stage, unless a wheel fails to install without them in the builder, where they stay.
  - Keep the user, `CMD ["sh", "-c", "exec uvicorn …"]`, the port and the health behaviour exactly as they are.
- [ ] **Step 4: Dependencies.**
  - For each candidate (`langchain-classic`, `pypdf`, `pillow`, `tiktoken` and the others the builder finds), check with `grep -rn "import <pkg>\|from <pkg>" app main.py scripts` and `pip show <pkg>` (Required-by) whether it's used directly or by a kept package.
  - Remove only packages that nothing imports and nothing kept requires, then recompile `requirements.txt`.
  - Record each kept or removed package and the reason in the report.
- [ ] **Step 5:** Run `pytest -q`, then `bash scripts/ci/service-health-smoke.sh intel-engine`. Expected: the tests pass, and the smoke passes with the clean stop. Record the image size, boot time and idle memory against Task 1, and the connection count from `brain_timing.py` with `TEST_DATABASE_URL`.
- [ ] **Step 6: Commits:**
  - `🔥 perf(intel-engine): keep one right-sized database pool`;
  - `🐳 perf(intel-engine): build a slimmer multi-stage image`;
  - `➖ chore(intel-engine): drop unused dependencies` (only if any were dropped);
  - `📝 docs(perf): record the pool and image numbers`.
- [ ] **Step 7: Runbook.** Add to the backlog's "P2 merge runbook (owner)": after the deploy, check the Railway Postgres connection count and set `DB_POOL_SIZE` and `DB_MAX_OVERFLOW` on the intel-engine service if needed.

### Task 7: ClickHouse dashboard queries read the summary tables

**Files:**

- Modify: `apps/analytics/src/app/api/stats/traffic/route.ts`, `stats/sentinel/route.ts`, `stats/trends/route.ts`; `journeys` and `logs` stay on raw events because they need individual rows (confirm, and write the reason in a code comment)
- Modify (if missing): `services/clickhouse/logs.xml` (TTL for `system.query_log`, `part_log`, `trace_log`, e.g. `event_date + INTERVAL 14 DAY`)
- Create: `services/clickhouse/tests/summary-queries.test.sh`
- Modify: `apps/analytics/src/app/api/stats/**/__tests__` (only where a route's SQL string is already pinned)

**Interfaces:**

- **Consumes:** the summary views from `services/clickhouse/migrations/V002__*.sql`. The builder reads the exact table and column names there.
- **Produces:** each changed route returns the same JSON shape as today.

- [ ] **Step 1: Measure before.**
  - For each of the five raw queries, run it against a local ClickHouse loaded with the existing test data, following the `services/clickhouse/tests/run.sh` pattern, one container, never the `aazucena-*` ones.
  - Record `read_rows` and `read_bytes` from `system.query_log`.
- [ ] **Step 2: Write `summary-queries.test.sh`** in the existing test style. For each rewritten query, it runs the old and new SQL on the same seeded data and asserts identical results. It also asserts that the `logs.xml` TTLs are present in `SHOW CREATE TABLE system.query_log`.
- [ ] **Step 3:** Run it. Expected: FAIL, because the new SQL isn't written yet.
- [ ] **Step 4:** Rewrite only the queries whose summary view holds the same grain and filter. Any that can't be matched exactly stay raw, with a comment. Add the TTLs.
- [ ] **Step 5:** Run the test script, `pnpm --filter analytics test` and `pnpm --filter analytics type-check`. Expected: all pass. Record the after `read_rows` and `read_bytes`.
- [ ] **Step 6: Commits:**
  - `⚡ perf(analytics): read dashboard totals from the ClickHouse summary tables`;
  - `🔧 chore(clickhouse): expire system logs after 14 days` (if added);
  - `📝 docs(perf): record the ClickHouse numbers`.

### Task 8: websocket and intel-bridge probes, final baseline

**Files:**

- Create: `services/websocket/scripts/perf/fanout.ts`
- Modify (only if the numbers show a need): `services/intel-bridge/checks.py` (concurrent forwarding with `asyncio.gather`)
- Modify: `docs/phase-5-testing.md`, `docs/next-release-backlog.md` (owner runbook lines), `docs/CONTEXT.md` (one line in the intel-engine build-pattern area: the brain streams `token` events; the truth check runs after the answer)

**Interfaces:**

- **Produces:** `pnpm --filter @aazucena/websocket-bridge exec tsx scripts/perf/fanout.ts --clients 200`. It starts the server in-process with a test HMAC secret, connects N `socket.io-client` sockets to room `activity`, sends 20 `/emit` events, and prints the median and p95 emit-to-receive time and the RSS delta per client. Check that `tsx` is already available; if it isn't, compile with `tsc` instead. No new dependency.

- [ ] **Step 1:** Write and run `fanout.ts` with 50 and 200 clients, and record the results.
- [ ] **Step 2: intel-bridge.** Time one poll cycle with 10 fake monitors whose forward target is a slow local stub (0.3 s). If the sequential forwarding adds more than 1 s per cycle:
  - add a test: `test_forwards_run_concurrently` (10 forwards against the 0.3 s stub finish in under 1 s);
  - make the change, then run `pytest -q` in intel-bridge.

  Otherwise record "no change needed" with the number.

- [ ] **Step 3: Websocket.** Change it only if the median is over 50 ms or the memory per client is over 100 KB. In that case, stop and report to the owner with the numbers, without changing anything.
- [ ] **Step 4: Final baseline table.** Before/after for every row from Tasks 1–7, plus the websocket and bridge probes.
- [ ] **Step 5: Owner runbook lines in the backlog:**
  - one real-model timing run: `brain_timing.py --real`, which is owner-only and reads the owner's keys from the environment (add the flag in this task);
  - after deploy, check on aazucena.com that Rin's first word appears quickly;
  - watch `VALIDATE_OUTPUT` steps still arriving in the analytics trajectories page.
- [ ] **Step 6: Commits:**
  - `⏱️ perf(websocket): add a fan-out timing probe`;
  - `⚡ perf(intel-bridge): forward pulses concurrently` (only if changed);
  - `📝 docs(perf): record the final service performance numbers`.

### Plan verification

- `services/intel-engine/.venv-tests/bin/pytest -q` passes, and `test_brain_pinned.py` still pins the same answer.
- `pnpm --filter portfolio test`, `pnpm --filter portfolio type-check` and `pnpm --filter analytics test` pass.
- `bash scripts/ci/service-health-smoke.sh intel-engine` passes, one service at a time.
- `docker run --rm -v "$PWD":/repo -w /repo --entrypoint circleci circleci/circleci-cli config validate .circleci/config.yml` passes.
- The baseline table has a before and an after for every change.
- Not verified locally: real-model latency and Railway behaviour (owner runbook).
