# intel-bridge as the One Health Owner: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** intel-bridge checks every service on one configured list every 5 minutes, reports each one under a single canonical name (DOWN when a check fails, never skipped), accepts only authenticated pulses, and warns when ClickHouse has pending migrations. The status page then shows OPERATIONAL when everything is up.

**Architecture:** `services/intel-bridge/main.py` (301 lines, one file) splits into four small modules: `config.py` for settings and startup refusal, `monitors.py` for the `MONITORS` list and canonical ids, `checks.py` for the checks and the heartbeat cycle, and `forwarder.py` for forwarding to the analytics ingest route. `main.py` keeps the FastAPI app and routes. Canonical ids live in one committed file, `service-ids.json`. Every reporter uses those ids, and the analytics status code maps old names onto them. The websocket heartbeat is untouched: the websocket plan removes it once this list is confirmed in production.

**Tech Stack:** Python 3.11, FastAPI, httpx (checks and forwarding; replaces `requests`), redis-py, clickhouse-connect, pytest. The analytics side is Next.js 16 with vitest.

**Spec:** `docs/features/clickhouse-and-intel-bridge.md`, section "intel-bridge becomes the one health owner". Also `docs/features/websocket-realtime.md` (Open item 1: the order of the cut-over; item 5: canonical id `websocket`).

## Global Constraints

- **Python:** Python 3.11, the same as intel-engine (`FROM python:3.11-slim` stays). Run the tests locally in `uv venv -p 3.11 .venv` inside `services/intel-bridge`.
- **Pinned dependencies** (exact `==`): `fastapi==0.165.0`, `uvicorn==0.55.0`, `httpx==0.29.0`, `pydantic==2.14.4`, `redis==8.2.0`, `clickhouse-connect==1.13.0`, `python-dotenv==1.0.1`. Dev: `pytest==9.2.0`. Drop `requests`. If a pin fails to install on 3.11, use the newest version that does, and ledger it.
- **Canonical ids:** exactly `cms`, `clickhouse`, `redis`, `intel-bridge`, `intel-engine`, `portfolio`, `analytics`, `websocket`, in `services/intel-bridge/service-ids.json`.
- **Legacy names map onto them:** `strapi`→`cms`, `strapi-cms`→`cms`, `clickhouse-olap`→`clickhouse`, `redis-cache`→`redis`, `analytics-dashboard`→`analytics`, `websocket-bridge`→`websocket`, `portfolio-frontend`→`portfolio`.
- **Cadence:** `HEARTBEAT_INTERVAL` defaults to `300` seconds and is accepted only between `60` and `900`. The status window stays 15 minutes.
- **Statuses:** only `UP`, `DEGRADED` and `DOWN`.
- **Auth:**
  - Pulses use the `X-Bridge-Secret` header, compared with `hmac.compare_digest`.
  - `BRIDGE_INBOUND_SECRET`, `INTERNAL_INGEST_URL`, `INGESTION_SECRET_KEY` and a non-empty `MONITORS` are required unless `BRIDGE_ENV=development`. `BRIDGE_ENV` defaults to `production`.
  - Callers read the shared value from `INTEL_BRIDGE_SECRET`.
- **Configuration hygiene:** no Docker hostnames or LAN IPs in code. `MONITORS` holds no secrets: passwords come from `REDIS_PASSWORD`, `CLICKHOUSE_USER` (default `dashboard_viewer`) and `CLICKHOUSE_PASSWORD`.
- **Tests:** no live network calls. Inject httpx `MockTransport` and fake Redis and ClickHouse clients.
- **Repo rules:**
  - Commit locally, one concern per commit, staging explicit paths. Subjects start with an emoji: `<emoji> type(scope): lower-case subject`, under 100 characters.
  - No AI attribution. Never push.
  - Never stage `apps/cms/src/extensions/documentation/documentation/1.0.0/full_documentation.json`.
- **API docs:** FastAPI's `/docs`, `/redoc` and `/openapi.json` are served only in development (`BRIDGE_ENV=development`, `ENGINE_ENV=development`). The committed `openapi.json` in each service is the contract, kept current by a test.
- **Production is the owner's:** no Railway or Vercel changes. The owner steps go in the README.

## Review Focus

1. **A monitored service that accepts the connection and never answers.** Its check ends at its own `timeout_s` as DOWN, and the other checks in the same cycle still report. Task 3 tests this.
2. **A malformed `MONITORS` value or a misspelt id in production.** The bridge refuses to start, and the message names the bad entry, instead of quietly checking nothing. Task 2 tests this.
3. **The ingest route answers 401 or 500.** The forward counts as failed and is logged with the status code. It does not count as processed, as it does today, because `requests.post` never raises on those. Task 4 tests this.
4. **During the rollout, rows under old and new names fall in the same 15-minute window.** The status page shows one row per service, and the newest wins. Task 6 tests this.
5. **The bridge restarts.** The first cycle runs at startup, not after the first 5-minute sleep, so a restart never opens a gap in the window. Task 3 tests this.

## Files

| File                                                                                                                             | Responsibility                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| `services/intel-bridge/config.py`                                                                                                | `Settings`, `load_settings(env)`, `ConfigError`                                   |
| `services/intel-bridge/service-ids.json`                                                                                         | the canonical ids                                                                 |
| `services/intel-bridge/monitors.py`                                                                                              | `Monitor`, `parse_monitors(raw)`, `SERVICE_IDS`                                   |
| `services/intel-bridge/monitors.example.json`                                                                                    | committed example list with placeholder hosts                                     |
| `services/intel-bridge/checks.py`                                                                                                | `CheckResult`, `Clients`, `run_check`, `run_cycle`, `to_payload`                  |
| `services/intel-bridge/forwarder.py`                                                                                             | `Forwarder` with counters                                                         |
| `services/intel-bridge/main.py`                                                                                                  | `create_app(settings)`, routes, heartbeat loop                                    |
| `services/intel-bridge/tests/`                                                                                                   | pytest suite; `conftest.py` sets `BRIDGE_ENV=development` before importing `main` |
| `services/intel-bridge/{requirements-dev.txt,pytest.ini,.gitignore,.env.example}`                                                | tooling                                                                           |
| `apps/analytics/src/lib/service-ids.ts` (+ test)                                                                                 | canonical ids, legacy map, display names                                          |
| `apps/analytics/src/lib/health-summary.ts` (+ test)                                                                              | `summarizeHealth(rows)` used by the public health route                           |
| `apps/cms/config/cron.ts`, `services/intel-engine/{main.py,app/core/telemetry.py}`, `apps/analytics/src/app/api/ingest/route.ts` | reporters: canonical ids, secret, cadence                                         |
| `.circleci/config.yml`                                                                                                           | `intel_bridge_tests` job                                                          |

---

### Task 1: Settings, test harness and authenticated pulses

**Files:**

- Create: `services/intel-bridge/config.py`, `requirements-dev.txt`, `pytest.ini` (`pythonpath = .`, `testpaths = tests`), `.gitignore` (`.venv`, `__pycache__/`, `.pytest_cache/`), `tests/conftest.py`, `tests/test_auth.py`
- Modify: `services/intel-bridge/main.py`, `requirements.txt` (the pins from Global Constraints)

**Interfaces:**

- Produces:
  - `class ConfigError(Exception)`.
  - `@dataclass(frozen=True) class Settings` with these fields:
    - `env: str`
    - `inbound_secret: str`
    - `ingest_url: str`
    - `ingest_secret: str`
    - `cors_origins: tuple[str, ...]`
    - `heartbeat_interval: int`
    - `monitors_raw: str`
    - `redis_password: str | None`
    - `clickhouse_user: str`
    - `clickhouse_password: str`
    - `clickhouse_secure: bool`
    - and the property `is_development: bool`
  - `load_settings(env: Mapping[str, str]) -> Settings`.
  - In `main.py`: `create_app(settings: Settings, *, run_heartbeat: bool = True) -> FastAPI`, plus the module-level `app = create_app(load_settings(os.environ))`. Importing `main` with bad settings raises, so uvicorn exits non-zero.

- [ ] **Step 1: Write the failing tests** in `tests/test_auth.py`. `conftest.py` sets `os.environ.setdefault("BRIDGE_ENV", "development")` before anything imports `main`, and provides a `make_settings(**overrides)` fixture.

```python
def test_production_requires_inbound_secret():
    with pytest.raises(ConfigError, match="BRIDGE_INBOUND_SECRET"):
        load_settings({"INTERNAL_INGEST_URL": "http://i", "INGESTION_SECRET_KEY": "k", "MONITORS": "[]"})

def test_production_requires_ingest_url_and_key():  # each missing one is named in the message
def test_development_allows_no_secret():            # load_settings({"BRIDGE_ENV": "development"}).inbound_secret == ""
def test_heartbeat_defaults_to_300():               # dev settings -> heartbeat_interval == 300
@pytest.mark.parametrize("value", ["59", "901", "abc"])
def test_heartbeat_out_of_range_is_refused(value):  # ConfigError naming HEARTBEAT_INTERVAL
def test_pulse_without_secret_is_401(client_with_secret):          # POST /pulse/health -> 401
def test_pulse_with_wrong_length_secret_is_401(client_with_secret):
def test_pulse_with_secret_is_accepted(client_with_secret):        # 200, body["status"] == "queued"
def test_import_refuses_in_production_without_secret():
    r = subprocess.run([sys.executable, "-c", "import main"], cwd=BRIDGE_DIR,
                       env={"PATH": os.environ["PATH"], "BRIDGE_ENV": "production"},
                       capture_output=True, text=True)
    assert r.returncode != 0 and "BRIDGE_INBOUND_SECRET" in r.stderr
```

`client_with_secret` is a `TestClient(create_app(make_settings(inbound_secret="s3cret"), run_heartbeat=False))`. The pulse body is `{"service": "cms", "status": "UP"}`.

- [ ] **Step 2: Run the tests and watch them fail**

Run: `cd services/intel-bridge && uv venv -p 3.11 .venv && .venv/bin/pip install -r requirements.txt -r requirements-dev.txt && .venv/bin/pytest -q`
Expected: FAIL (`ModuleNotFoundError: config`, or a collection error).

- [ ] **Step 3: Implement `config.py` and refactor `main.py`**

- **Defaults:** `BRIDGE_ENV` is `production`, and `BRIDGE_CORS_ORIGINS` keeps today's default. `CLICKHOUSE_USER` is `dashboard_viewer`, and `CLICKHOUSE_SECURE` is `true`.
- **Production check:** outside development, collect every missing required variable (`BRIDGE_INBOUND_SECRET`, `INTERNAL_INGEST_URL`, `INGESTION_SECRET_KEY`) into one `ConfigError` message.
- **`main.py`:**
  - Build everything inside `create_app`, so no module globals hold settings.
  - `verify_bridge_secret` is open only when `settings.is_development` and the secret is empty. Otherwise it compares with `hmac.compare_digest(given.encode(), secret.encode())`.
  - Keep the routes' current behaviour. Later tasks replace their internals.

- [ ] **Step 4: Run the tests and watch them pass**

Run: `.venv/bin/pytest -q`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add services/intel-bridge/{config.py,main.py,requirements.txt,requirements-dev.txt,pytest.ini,.gitignore,tests/conftest.py,tests/test_auth.py}
git commit -m "🔒 feat(intel-bridge): refuse to start without the pulse secret outside development"
```

### Task 2: Canonical ids and the MONITORS list

**Files:**

- Create: `services/intel-bridge/service-ids.json`, `monitors.py`, `monitors.example.json`, `tests/test_monitors.py`
- Modify: `services/intel-bridge/config.py` (replace `monitors_raw` with `monitors: tuple[Monitor, ...]`)

**Interfaces:**

- Consumes: `Settings`, `ConfigError`, `load_settings` (Task 1).
- Produces:
  - `SERVICE_IDS: tuple[str, ...]`, loaded from `service-ids.json`.
  - `CheckType = Literal["http", "http_json", "redis", "clickhouse"]`.
  - `@dataclass(frozen=True) class Monitor` with `id: str`, `check: CheckType`, `url: str | None`, `host: str | None`, `port: int | None`, `timeout_s: float = 5.0` and `expect_migration: str | None`.
  - `parse_monitors(raw: str) -> tuple[Monitor, ...]`.
  - `Settings.monitors`.

- [ ] **Step 1: Write the failing tests** in `tests/test_monitors.py`. Each refusal raises `ConfigError` whose message contains the entry's index and, if present, its id.

```python
def test_service_ids_are_the_canonical_eight():
    assert SERVICE_IDS == ("cms", "clickhouse", "redis", "intel-bridge", "intel-engine", "portfolio", "analytics", "websocket")
def test_parses_each_check_type():   # http and http_json need url; redis defaults port 6379; clickhouse 8123
def test_refuses_invalid_json():
def test_refuses_unknown_id():        # {"id": "strapi", ...} -> message names "strapi" and index 0
def test_refuses_intel_bridge():      # the bridge reports itself; it is never a monitor
def test_refuses_duplicate_id():
def test_refuses_unknown_check_type():
def test_refuses_unknown_key():       # {"id": "cms", "check": "http", "url": "...", "timout_s": 3} names "timout_s"
def test_refuses_http_without_url_or_non_http_scheme():
@pytest.mark.parametrize("t", [0, -1, 31])
def test_refuses_timeout_out_of_range(t):
def test_expect_migration_only_on_clickhouse_and_shaped_vnnn():   # "V010" ok; "10" refused; on redis refused
def test_production_refuses_empty_monitors():                     # load_settings(prod env, MONITORS="[]") -> names MONITORS
def test_example_file_parses_and_uses_canonical_ids():
    monitors = parse_monitors(Path("monitors.example.json").read_text())
    assert {m.id for m in monitors} == {"cms", "clickhouse", "redis", "intel-engine", "portfolio", "analytics"}
def test_expect_migration_in_example_is_the_latest_migration_file():
    latest = max(p.name[:4] for p in (REPO / "services/clickhouse/migrations").glob("V[0-9][0-9][0-9]__*.sql"))
    assert next(m for m in parse_monitors(EXAMPLE) if m.id == "clickhouse").expect_migration == latest
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `.venv/bin/pytest tests/test_monitors.py -q`
Expected: FAIL (`ModuleNotFoundError: monitors`).

- [ ] **Step 3: Implement `monitors.py`, the two JSON files, and the `config.py` change**

- **`monitors.example.json`** uses Railway private-network placeholders:
  - `http://cms.railway.internal:1337/_health` (`http`; Strapi answers 204)
  - `clickhouse.railway.internal` port `8123` (`clickhouse`, `expect_migration` `"V010"`)
  - `redis.railway.internal` (`redis`)
  - `http://intel-engine.railway.internal:8000/health` (`http_json`)
  - `https://aazucena.com/api/health` (`http_json`)
  - `https://analytics.example.com/api/health` (`http_json`; the README says to replace the host)
  - It has no `websocket` entry yet: the websocket service has no `/health` until the websocket plan.
- **`load_settings`** parses `MONITORS`, which defaults to `[]`, and refuses an empty list outside development.

- [ ] **Step 4: Run the whole suite and watch it pass**

Run: `.venv/bin/pytest -q`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add services/intel-bridge/{service-ids.json,monitors.py,monitors.example.json,config.py,tests/test_monitors.py}
git commit -m "✨ feat(intel-bridge): one monitor list from MONITORS with canonical service ids"
```

### Task 3: Checks, the cycle, and the pending-migrations warning

**Files:**

- Create: `services/intel-bridge/checks.py`, `tests/test_checks.py`
- Modify: `services/intel-bridge/main.py` (the heartbeat loop calls `run_cycle`; remove `check_external_services` and the global clients)

**Interfaces:**

- Consumes: `Monitor`, `Settings.monitors`, `Settings.heartbeat_interval` (Tasks 1–2).
- Produces:
  - `Status = Literal["UP", "DEGRADED", "DOWN"]` and `DEGRADED_LATENCY_MS = 2000`.
  - `@dataclass(frozen=True) class CheckResult` with `service: str`, `status: Status`, `latency_ms: int` and `message: str`.
  - `@dataclass class Clients` with these members:
    - `http: httpx.AsyncClient`
    - `redis_for: Callable[[Monitor], Any]`
    - `clickhouse_for: Callable[[Monitor], Any]`
    - `reset(monitor_id: str) -> None`, which drops a cached client so the next cycle reconnects
  - `async run_check(monitor: Monitor, clients: Clients) -> CheckResult`.
  - `async run_cycle(monitors: Sequence[Monitor], clients: Clients, forward: Callable[[dict], Awaitable[bool]], self_message: str) -> list[CheckResult]`.
  - `to_payload(result: CheckResult) -> dict`, which returns the keys `type="system_integrity"`, `service`, `status`, `latency_ms` and `message`.

**Rules:**

- **`http`:** a 2xx status is UP, or DEGRADED when slower than `DEGRADED_LATENCY_MS`. Anything else, a timeout or a connection error is DOWN, and the message names the status or the error.
- **`http_json`:** the same, but the body must be JSON. Its `status` field, when it is one of the three statuses, wins over UP (a slow UP still becomes DEGRADED). A body that isn't JSON is DOWN ("invalid JSON").
- **`redis`:** `ping()` returning True is UP. False or an exception is DOWN, and the exception also calls `reset`.
- **`clickhouse`:** `ping()` must succeed, or the check is DOWN with `reset`. With `expect_migration` set, it then runs `SELECT max(version) FROM analytics.schema_migrations`:
  - lower than expected: DEGRADED, "pending migrations: applied up to V009, expected V010"
  - table missing: DEGRADED, "no migration record: run migrate.sh adopt"
  - any other query error: DEGRADED, with the error
  - higher than expected: UP, "applied V011 is newer than MONITORS expects (V010)"
- **Timeouts and the blocking clients:**
  - Every check is bounded by `asyncio.wait_for(…, monitor.timeout_s)`.
  - The blocking Redis and ClickHouse calls run in `asyncio.to_thread`.
- **`run_cycle`:**
  - It first forwards the bridge's own row: `intel-bridge`, UP, `self_message`.
  - Then it runs every check concurrently, so one hung service never delays the others.
  - It forwards one row per monitor.
  - A check that raises anything unexpected becomes DOWN ("check failed: …"). No monitor is ever skipped.
- **Heartbeat loop (`main.py`):** it runs `run_cycle` immediately at startup, then sleeps `heartbeat_interval`. Its task is cancelled on shutdown.

- [ ] **Step 1: Write the failing tests** in `tests/test_checks.py`. Build `Clients` from `httpx.AsyncClient(transport=httpx.MockTransport(handler))` and small fake classes for Redis and ClickHouse. Run the async tests with `asyncio.run` inside plain tests, so no plugin is needed.

```python
def test_http_204_is_up():
def test_http_500_is_down_and_names_the_status():
def test_http_slow_2xx_is_degraded():                # handler sleeps past DEGRADED_LATENCY_MS? patch the constant to 0
def test_http_timeout_is_down():                     # handler raises httpx.ReadTimeout
def test_hanging_check_ends_at_its_timeout():        # transport awaits forever; timeout_s=0.2; DOWN within 1 s
def test_http_json_status_field_wins():              # {"status": "DEGRADED"} -> DEGRADED
def test_http_json_invalid_body_is_down():
def test_redis_ping_false_is_down():
def test_redis_exception_is_down_and_resets_client():
def test_clickhouse_ping_failure_is_down():
def test_clickhouse_pending_migration_is_degraded(): # max(version)="V009", expect "V010"; message names both
def test_clickhouse_missing_record_is_degraded():    # query raises "UNKNOWN_TABLE"-like error -> "run migrate.sh adopt"
def test_clickhouse_newer_than_expected_is_up_with_note():
def test_cycle_reports_bridge_first_then_one_row_per_monitor():
def test_cycle_turns_an_unexpected_exception_into_down():   # clickhouse_for raises RuntimeError
def test_cycle_checks_run_concurrently():            # two 0.3 s checks finish in < 0.5 s
def test_heartbeat_runs_a_cycle_before_sleeping():   # patch asyncio.sleep to raise CancelledError; one cycle recorded
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `.venv/bin/pytest tests/test_checks.py -q`
Expected: FAIL (`ModuleNotFoundError: checks`).

- [ ] **Step 3: Implement `checks.py` and wire the heartbeat in `main.py`**

`Clients` for production:

- **Redis:** `redis.Redis(host, port, password=settings.redis_password, socket_timeout=monitor.timeout_s)`.
- **ClickHouse:** `clickhouse_connect.get_client(host=…, port=…, username=settings.clickhouse_user, password=…, secure=settings.clickhouse_secure, connect_timeout=monitor.timeout_s)`.
- **Caching:** both are cached by monitor id.

- [ ] **Step 4: Run the whole suite and watch it pass**

Run: `.venv/bin/pytest -q`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add services/intel-bridge/{checks.py,main.py,tests/test_checks.py}
git commit -m "✨ feat(intel-bridge): check every monitor each cycle and report failures as down"
```

### Task 4: Forwarder, pulse validation, `/health` and `/status`

**Files:**

- Create: `services/intel-bridge/forwarder.py`, `export_openapi.py`, `openapi.json`, `tests/test_forwarder.py`, `tests/test_routes.py`, `tests/test_openapi.py`
- Modify: `services/intel-bridge/main.py`

**Interfaces:**

- Consumes: `Settings`, `SERVICE_IDS`, `CheckResult`, `run_cycle` (Tasks 1–3).
- Produces: `class Forwarder`, with:
  - `__init__(self, http: httpx.AsyncClient, url: str, secret: str)`
  - `async forward(self, payload: dict) -> bool`
  - counters `forwarded: int` and `failed: int`, and `last_ok_at: float | None`

  `main.py` passes `Forwarder.forward` to `run_cycle`. The app keeps `last_results: dict[str, CheckResult]`, updated by each cycle.

**Rules:**

- **`forward`:**
  - It POSTs JSON to `url` with the header `x-secret-key: <secret>` and a 5 s timeout.
  - A 2xx response increments `forwarded` and returns True.
  - A non-2xx response or an exception increments `failed`, logs a warning through `logging.getLogger("intel_bridge")` with the status code or the error, and returns False.
  - An empty `url` (development only) logs once at info level and returns False without counting.
- **`/pulse/health`:**
  - `service` must be in `SERVICE_IDS` and `status` must be `UP`, `DEGRADED` or `DOWN`. Anything else is a 422 that lists the allowed values.
  - Each pulse is forwarded in a background task, as today.
- **`/pulse/ai`:** unchanged apart from going through `Forwarder`.
- **`GET /health`:** JSON with these keys:
  - `status` `"UP"`, `service` `"intel-bridge"`, `uptime_s`
  - `forwarded`, `failed`, `last_cycle_at` (ISO timestamp or null)
  - `monitors`, a map of id to `{status, message}` from the last cycle
- **`GET /status`:** stays an HTML page, rendered from `last_results`: one row per monitor (id, status, message, latency) plus the counters.
  - Drop the Tailwind CDN script and the glass styling. Use a small inline `<style>` with no external requests.
  - Escape every value with `html.escape`, because messages can carry error text.
  - Keep the 5 s meta refresh.

- [ ] **Step 1: Write the failing tests**

```python
# tests/test_forwarder.py
def test_2xx_counts_as_forwarded():
def test_401_counts_as_failed_and_logs_the_status(caplog):   # forwarded stays 0; "401" in caplog.text
def test_500_counts_as_failed():
def test_connection_error_counts_as_failed():
def test_sends_the_ingest_secret_header():                   # handler asserts request.headers["x-secret-key"] == "k"
def test_empty_url_is_not_counted():

# tests/test_routes.py  (create_app(make_settings(...), run_heartbeat=False))
def test_pulse_health_rejects_legacy_name():                 # {"service": "strapi-cms", "status": "UP"} -> 422
def test_pulse_health_rejects_unknown_status():              # "OK" -> 422
def test_health_reports_counters_and_last_cycle():           # seed app.state.last_results; JSON keys as listed
def test_status_page_lists_every_monitor_and_escapes():      # message "<script>" appears as "&lt;script&gt;"
def test_status_page_loads_nothing_external():               # no "cdn.tailwindcss.com", no "<script src"
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `.venv/bin/pytest tests/test_forwarder.py tests/test_routes.py -q`
Expected: FAIL (`ModuleNotFoundError: forwarder`; the route tests fail on the 200 response that should be a 422).

- [ ] **Step 3: Implement `forwarder.py` and update the routes in `main.py`**

- [ ] **Step 4: Run the whole suite and watch it pass**

Run: `.venv/bin/pytest -q`
Expected: all pass.

- [ ] **Step 5: Commit, one commit per concern**

```bash
git add services/intel-bridge/{forwarder.py,main.py,tests/test_forwarder.py}
git commit -m "🐛 fix(intel-bridge): count a rejected forward as failed and log it"
git add services/intel-bridge/{main.py,tests/test_routes.py}
git commit -m "✨ feat(intel-bridge): validate pulse names and list every monitor on health and status"
```

Write the forwarder change first and commit it, then write the validation and pages. If the two can't be separated cleanly in `main.py`, make one commit, `✨ feat(intel-bridge): forward with failure counts and list every monitor on health and status`, and ledger it.

**The API contract (Steps 6–9).** The bridge's callers deploy separately from it, so its spec is committed and checked. The live docs routes (`/docs`, `/redoc`, `/openapi.json`) are served only when `BRIDGE_ENV=development`.

- **Produces:** `export_openapi.py`, a script that writes `json.dumps(app.openapi(), indent=2, sort_keys=True) + "\n"` to `services/intel-bridge/openapi.json`. It builds the app with `create_app(load_settings({"BRIDGE_ENV": "development"}), run_heartbeat=False)`.

- [ ] **Step 6: Write the failing tests** in `tests/test_openapi.py`:

```python
def test_committed_spec_matches_the_app():
    app = create_app(make_settings(), run_heartbeat=False)
    committed = json.loads(Path("openapi.json").read_text())
    assert app.openapi() == committed, "openapi.json is stale: run .venv/bin/python export_openapi.py"
def test_spec_documents_the_pulse_contract():   # "/pulse/health" and "/pulse/ai" in paths; X-Bridge-Secret named in a description
def test_docs_routes_are_off_in_production():   # create_app(make_settings(env="production", inbound_secret="s")) -> GET /docs, /redoc, /openapi.json all 404
def test_docs_routes_are_on_in_development():   # make_settings() -> GET /docs 200
```

- [ ] **Step 7: Run the tests and watch them fail**

Run: `.venv/bin/pytest tests/test_openapi.py -q`
Expected: FAIL. `openapi.json` doesn't exist, and `/docs` answers 200 in production.

- [ ] **Step 8: Implement**

- In `create_app`, pass `docs_url`, `redoc_url` and `openapi_url` as `None` unless `settings.is_development`. `app.openapi()` still works with `openapi_url=None`.
- Give the two pulse routes a `summary`, and a description that names the `X-Bridge-Secret` header and the canonical ids.
- Write `export_openapi.py` and run it.

- [ ] **Step 9: Run the whole suite and commit**

Run: `.venv/bin/pytest -q`
Expected: all pass.

```bash
git add services/intel-bridge/{main.py,export_openapi.py,openapi.json,tests/test_openapi.py}
git commit -m "📝 feat(intel-bridge): commit the openapi contract and serve docs only in development"
```

Any later task that changes a route reruns `export_openapi.py` and commits `openapi.json` with it.

### Task 5: Every reporter uses a canonical id, the secret and the 5-minute cadence

**Files:**

- Modify:
  - `apps/cms/config/cron.ts`
  - `services/intel-engine/main.py`, `services/intel-engine/app/core/telemetry.py`
  - `apps/analytics/src/app/api/ingest/route.ts` (the `websocket-bridge` self-report)
  - `packages/analytics/src/schemas/ingest.ts` (the `service` description)
- Create: `services/intel-engine/tests/test_bridge_reporting.py`, `services/intel-bridge/tests/test_reporters.py`

**Interfaces:**

- Consumes: `service-ids.json` (Task 2) and the `X-Bridge-Secret` contract (Task 1).
- Produces: nothing new. Every reporter now sends ids from the canonical list.

**Rules:**

- **CMS cron:**
  - Schedule `'*/5 * * * *'`, service `'cms'`.
  - Header `X-Bridge-Secret: process.env.INTEL_BRIDGE_SECRET` when set. When it's unset, log a warning once and still send, so a development bridge accepts it.
- **intel-engine pulse:**
  - Service `"intel-engine"`, which is unchanged.
  - Interval `int(os.getenv("HEARTBEAT_INTERVAL", "300"))`, replacing the fixed 60 s.
- **intel-engine telemetry** (`IntelTelemetry.pulse_inference`):
  - Send `X-Bridge-Secret` from `INTEL_BRIDGE_SECRET`.
  - Drop the unused `INGESTION_SECRET_KEY` read.
- **Analytics ingest route:** the failed-broadcast self-report sends `service: 'websocket'` instead of `'websocket-bridge'`. Nothing else about that handler changes, because the websocket plan owns it.
- **`packages/analytics` schema:** the description lists the canonical ids. It's text only, so no changeset is needed unless the package's tests snapshot it.

- [ ] **Step 1: Write the failing tests**

```python
# services/intel-engine/tests/test_bridge_reporting.py  (monkeypatch requests.post; no network)
def test_inference_telemetry_sends_the_bridge_secret(monkeypatch):
    monkeypatch.setenv("INTEL_BRIDGE_SECRET", "s3cret")
    # build IntelTelemetry() after setenv; call pulse_inference(...); captured headers["X-Bridge-Secret"] == "s3cret"
def test_heartbeat_interval_defaults_to_300(monkeypatch):   # read the interval the loop sleeps (patch asyncio.sleep to record and cancel)

# services/intel-bridge/tests/test_reporters.py  (reads repo files; REPO = Path(__file__).parents[3])
REPORTERS = ["apps/cms/config/cron.ts", "services/intel-engine/main.py",
             "apps/analytics/src/app/api/ingest/route.ts", "apps/analytics/src/app/api/health/route.ts"]
SERVICE_RE = re.compile(r"""["']?service["']?\s*:\s*["']([a-z0-9-]+)["']""")
def test_every_reporter_uses_a_canonical_id():
    for path in REPORTERS:
        ids = SERVICE_RE.findall((REPO / path).read_text())
        assert ids, f"{path}: no service id found (the pattern no longer matches?)"
        assert set(ids) <= set(SERVICE_IDS), f"{path}: {set(ids) - set(SERVICE_IDS)}"
def test_cms_cron_and_engine_telemetry_send_the_secret():   # "X-Bridge-Secret" in cron.ts and in telemetry.py
def test_cms_cron_runs_every_five_minutes():                 # "'*/5 * * * *'" in cron.ts
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `cd services/intel-engine && .venv/bin/pytest tests/test_bridge_reporting.py -q; cd ../intel-bridge && .venv/bin/pytest tests/test_reporters.py -q`
Expected: FAIL. No header is sent; `strapi-cms` and `websocket-bridge` are not canonical; the cron runs every minute.

- [ ] **Step 3: Make the changes listed under Rules**

- [ ] **Step 4: Run the tests and check the types**

Run:

- `cd services/intel-engine && .venv/bin/pytest -q`
- `cd services/intel-bridge && .venv/bin/pytest -q`
- `pnpm --filter analytics type-check`
- `pnpm --filter analytics test`

Expected: all pass, 0 type errors.

- [ ] **Step 5: Commit, one per service**

```bash
git add apps/cms/config/cron.ts
git commit -m "🔒 fix(cms): sign the heartbeat and report it as cms every five minutes"
git add services/intel-engine/main.py services/intel-engine/app/core/telemetry.py services/intel-engine/tests/test_bridge_reporting.py
git commit -m "🔒 fix(intel-engine): sign ai telemetry and pulse every five minutes"
git add apps/analytics/src/app/api/ingest/route.ts packages/analytics/src/schemas/ingest.ts
git commit -m "🏷️ fix(analytics): report the websocket broadcast under its canonical id"
git add services/intel-bridge/tests/test_reporters.py
git commit -m "✅ test(intel-bridge): every health reporter uses a canonical service id"
```

The guard test passes only after the three fixes, so commit it last.

### Task 6: The status page reads canonical ids, with the newest row winning and a silent bridge shown as down

**Files:**

- Create: `apps/analytics/src/lib/service-ids.ts`, `service-ids.test.ts`, `health-summary.ts`, `health-summary.test.ts`
- Modify: `apps/analytics/src/app/api/health/public/route.ts`, `apps/analytics/src/app/status/page.tsx` (replace its local `SERVICE_DISPLAY_NAMES`)

**Interfaces:**

- Consumes: `services/intel-bridge/service-ids.json` (Task 2), read **only by the test**. The app keeps its own copy, because the analytics build cannot import from `services/`.
- Produces:
  - `SERVICE_IDS: readonly string[]` and `LEGACY_SERVICE_IDS: Record<string, string>` (the map in Global Constraints).
  - `canonicalServiceId(name: string): string`, which returns the canonical id, or the name unchanged when it's unknown.
  - `SERVICE_DISPLAY_NAMES: Record<string, string>`:

    | id             | display name   |
    | -------------- | -------------- |
    | `cms`          | CMS            |
    | `clickhouse`   | Analytics DB   |
    | `redis`        | Cache          |
    | `intel-bridge` | Health monitor |
    | `intel-engine` | AI engine      |
    | `portfolio`    | Portfolio      |
    | `analytics`    | Analytics      |
    | `websocket`    | Realtime       |

  - `type HealthRow = { service: string; status: string; latency_ms: number; timestamp: string }`.
  - `summarizeHealth(rows: HealthRow[]): { overall: 'OPERATIONAL' | 'DEGRADED' | 'MAINTENANCE'; label: string; services: Record<string, { status: string; latency: number; last_pulse: string | null; message?: string }> }`.

**Rules for `summarizeHealth`:**

- Rows are canonicalised first, and the newest timestamp per canonical id wins.
- If there are no rows at all: `MAINTENANCE`, "No Signal — Monitoring Gap".
- If there are rows but none for `intel-bridge`: add `intel-bridge` as `{status: 'DOWN', latency: 0, last_pulse: null, message: 'no pulse in 15 minutes'}`.
- Then:
  - any DOWN: `DEGRADED`, "Partial Outage"
  - else any DEGRADED: `DEGRADED`, "Degraded Performance" (today this case falls through to MAINTENANCE)
  - else all UP: `OPERATIONAL`, "All Systems Functional"

The route's response shape and cache headers stay as they are.

**Route query:** replace `ORDER BY timestamp DESC LIMIT 20`, which drops services once the window holds more than 20 rows, with:

```sql
SELECT service, argMax(status, timestamp) AS status, argMax(latency_ms, timestamp) AS latency_ms, max(timestamp) AS timestamp
FROM analytics.system_integrity WHERE timestamp >= subtractMinutes(now(), 15) GROUP BY service
```

Then return `summarizeHealth(rows)` inside the same envelope.

- [ ] **Step 1: Write the failing tests**

```ts
// service-ids.test.ts
it('matches the bridge list', () => {
  const bridge = JSON.parse(
    readFileSync(resolve(__dirname, '../../../../services/intel-bridge/service-ids.json'), 'utf8'),
  );
  expect([...SERVICE_IDS]).toEqual(bridge);
});
it('maps every legacy name onto a canonical id', () => {
  /* each value of LEGACY_SERVICE_IDS is in SERVICE_IDS */
});
it('has a display name for every canonical id', () => {
  /* keys of SERVICE_DISPLAY_NAMES equal SERVICE_IDS */
});

// health-summary.test.ts
it('merges legacy and canonical rows, newest wins', () => {
  // strapi-cms DOWN at 10:00 and cms UP at 10:05 -> services.cms.status === 'UP', no 'strapi-cms' key
});
it('shows a silent bridge as down', () => {
  /* only cms UP -> intel-bridge DOWN, overall DEGRADED */
});
it('reports degraded-only as DEGRADED, not MAINTENANCE', () => {});
it('is OPERATIONAL when every service including the bridge is UP', () => {});
it('is MAINTENANCE with no rows', () => {});
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `pnpm --filter analytics test`
Expected: FAIL (the modules don't exist).

- [ ] **Step 3: Implement both modules, then use them in the route and on the status page**

- [ ] **Step 4: Run the tests, type-check and lint**

Run: `pnpm --filter analytics test && pnpm --filter analytics type-check && pnpm --filter analytics lint`
Expected: all pass. The analytics token-usage guard in design-system stays green: `pnpm --filter @aazucena/design-system test`.

- [ ] **Step 5: Commit**

```bash
git add apps/analytics/src/lib/{service-ids.ts,service-ids.test.ts}
git commit -m "🏷️ feat(analytics): canonical service ids with a map for the old names"
git add apps/analytics/src/lib/{health-summary.ts,health-summary.test.ts} apps/analytics/src/app/api/health/public/route.ts apps/analytics/src/app/status/page.tsx
git commit -m "🐛 fix(analytics): one row per service on the status page and a silent bridge shows as down"
```

### Task 7: CI job, configuration files and the owner runbook

**Files:**

- Create: `services/intel-bridge/.env.example`
- Modify:
  - `.circleci/config.yml`
  - `services/intel-bridge/{README.md,compose.yml}`
  - `docs/CONTEXT.md` (one line under Critical Build Patterns)
  - `docs/next-release-backlog.md`
  - `docs/features/clickhouse-and-intel-bridge.md` (status line)

**Interfaces:**

- Consumes: every name from Tasks 1–6.
- Produces: nothing.

- [ ] **Step 1: Add the CI job**

Add an `intel_bridge_tests` job: a `cimg/python:3.11` docker executor, `checkout`, then:

```
cd services/intel-bridge && pip install -r requirements.txt -r requirements-dev.txt && pytest -q
```

Add it to the `quality_gate` workflow next to `clickhouse_migrations`, with no `requires`. The reporter guard reads files across the repo, which `checkout` provides.

Run: `circleci config validate .circleci/config.yml` if the CLI is installed. Otherwise run `python3 -c "import yaml,sys; yaml.safe_load(open('.circleci/config.yml'))"`.
Expected: valid.

- [ ] **Step 2: Write the configuration files**

- **`.env.example`:** every variable `config.py` reads, with a one-line comment each.
  - `MONITORS` holds the example list on one line, and a comment points to `monitors.example.json`.
  - `BRIDGE_ENV=development` is set for local work, with a comment that production leaves it unset.
- **`compose.yml`:** add `BRIDGE_ENV=development`, `HEARTBEAT_INTERVAL=300`, `MONITORS=${MONITORS:-[]}`. Remove `STRAPI_URL`, which nothing reads.

- [ ] **Step 3: Rewrite the README** in the repo's plain style:
  - **Role:** the one health owner; the websocket service does realtime only once its plan lands.
  - **Endpoints.**
  - **The `MONITORS` format:** the four check types, the fields, and the canonical ids.
  - **The status rules:** DOWN instead of skipping, DEGRADED above 2 s, and the migration warning.
  - **How to run the tests:** `uv venv -p 3.11 .venv`, then `pytest`.
  - **An Owner runbook, in this order:**
    1. Pick one secret value. Set `INTEL_BRIDGE_SECRET` on the CMS (Railway) and on intel-engine, and deploy both. An old bridge either has no secret (open) or already checks the same value.
    2. On intel-bridge, set:
       - `BRIDGE_INBOUND_SECRET` (the same value)
       - `MONITORS` (from the example, with the real private hostnames and the analytics URL)
       - `HEARTBEAT_INTERVAL=300`
       - `CLICKHOUSE_USER=dashboard_viewer` and its password
       - `INTERNAL_INGEST_URL` and `INGESTION_SECRET_KEY`

       Leave `BRIDGE_ENV` unset. Deploy. The bridge refuses to start if anything required is missing, and the deploy log says which variable.

    3. Check the public status page over 30 minutes: every service appears under its canonical name, and the overall status is OPERATIONAL.
    4. Only then may the websocket plan remove `heartbeat.ts` (its Open item 1).
    5. When a new ClickHouse migration ships, update `expect_migration` in `MONITORS` (the test compares the example with the latest migration file).

- [ ] **Step 4: Update the docs**

- **`docs/CONTEXT.md`:** one paragraph, "**intel-bridge owns health.**" Cover `MONITORS`, the canonical ids in `service-ids.json` mirrored in `apps/analytics/src/lib/service-ids.ts` (a test keeps them equal), the 5-minute cadence, the required secret, and the pending-migrations warning.
- **Backlog:** add the owner runbook item, with a link to the README section.
- **Spec status line:** "intel-bridge half planned in `docs/superpowers/plans/2026-11-28-intel-bridge-health-owner.md`".

Run: `pnpm exec prettier --check services/intel-bridge/README.md docs/CONTEXT.md docs/next-release-backlog.md`
Expected: clean. Format a file that fails, unless it failed before your edit.

- [ ] **Step 5: Commit**

```bash
git add .circleci/config.yml
git commit -m "👷 ci(intel-bridge): run the bridge tests on main"
git add services/intel-bridge/{.env.example,compose.yml,README.md}
git commit -m "📝 docs(intel-bridge): monitors format, status rules and the owner runbook"
git add docs/CONTEXT.md docs/next-release-backlog.md docs/features/clickhouse-and-intel-bridge.md
git commit -m "📝 docs: intel-bridge owns health"
```

---

### Task 8: intel-engine's API contract

**Files:**

- Create:
  - `services/intel-engine/export_openapi.py`, `openapi.json`
  - `tests/conftest.py`, `tests/test_openapi.py`
- Modify:
  - `services/intel-engine/main.py`
  - `services/intel-engine/compose.yml` (add `ENGINE_ENV=development`)
  - `services/intel-engine/README.md` (an "API contract" section)
  - `.circleci/config.yml` (an `intel_engine_tests` job)

**Interfaces:**

- Consumes: nothing from earlier tasks. It follows the same pattern as Task 4, Steps 6–9.
- Produces: `ENGINE_ENV` (default `production`; docs routes only when `development`), and `export_openapi.py`, which writes `json.dumps(main.app.openapi(), indent=2, sort_keys=True) + "\n"` to `openapi.json`.

**Importing the app in a test.** `main.py` imports the full stack at module level: it builds SQLAlchemy async engines in `app/core/database.py` and runs `IntelBrain()` and `KnowledgeIndexer()`.

- **Setup:** `tests/conftest.py` sets placeholder values before any import:
  - `DATABASE_URL` pointing at `127.0.0.1:1`
  - fake `ANTHROPIC_API_KEY` and `VOYAGE_API_KEY`
  - `ENGINE_ENV=development`

  Creating an engine does not connect, and the lifespan doesn't run unless a `TestClient` is entered as a context manager.

- **If an import still opens a connection or calls an API,** move that call into the lifespan or behind first use, and ledger it. No test may reach the network.

- [ ] **Step 1: Write the failing tests** in `tests/test_openapi.py`:

```python
def test_committed_spec_matches_the_app():
    import main
    committed = json.loads((ENGINE_DIR / "openapi.json").read_text())
    assert main.app.openapi() == committed, "openapi.json is stale: run .venv/bin/python export_openapi.py"
def test_docs_routes_follow_engine_env(monkeypatch):
    # build the app twice through a small factory or importlib.reload with ENGINE_ENV=production / development:
    # production -> GET /docs, /redoc, /openapi.json are 404 (TestClient without the context manager); development -> /docs is 200
```

- [ ] **Step 2: Set up a full 3.11 environment and watch the tests fail**

Run:

- `cd services/intel-engine && uv venv -p 3.11 .venv --clear`
- `.venv/bin/pip install -r requirements.txt -r requirements-dev.txt httpx`
- `.venv/bin/pytest -q`

Expected: `test_sage.py` and Task 5's tests pass. The new tests fail: `openapi.json` doesn't exist, and `/docs` answers 200 in production. If `httpx` is missing from `requirements-dev.txt`, add it, pinned to `0.29.0`.

- [ ] **Step 3: Implement**

- Read `ENGINE_ENV` once in `main.py`. Pass `docs_url`, `redoc_url` and `openapi_url` as `None` outside development.
- Write `export_openapi.py` and run it.
- Add the CI job:
  - a `cimg/python:3.11` docker executor
  - commands: `cd services/intel-engine && pip install -r requirements.txt -r requirements-dev.txt && pytest -q`
  - put it in `quality_gate` next to `intel_bridge_tests`
- Add the README section: the committed spec is the contract; rerun `export_openapi.py` after changing a route.

- [ ] **Step 4: Run the whole suite**

Run: `.venv/bin/pytest -q` and validate `.circleci/config.yml` as in Task 7, Step 1.
Expected: all pass, and the config is valid.

- [ ] **Step 5: Commit**

```bash
git add services/intel-engine/{main.py,export_openapi.py,openapi.json,compose.yml,README.md,requirements-dev.txt,tests/conftest.py,tests/test_openapi.py}
git commit -m "📝 feat(intel-engine): commit the openapi contract and serve docs only in development"
git add .circleci/config.yml
git commit -m "👷 ci(intel-engine): run the engine tests on main"
```

---

## Calls made in this plan (author's, for the owner to check)

- **DEGRADED above 2 s.** The websocket heartbeat used 500 ms. A cold Vercel function often takes longer than that, which would flap the status page.
- **Pending migrations show as DEGRADED.** A migration newer than `MONITORS` expects is UP with a note. Checksum mismatches stay with `migrate.sh status`: the bridge can't see the migration files, so it compares only the highest applied version.
- **The bridge reads ClickHouse as `dashboard_viewer`** (SELECT only), not as the admin.
- **Push pulses stay, pull checks are added.** The CMS cron and intel-engine keep pulsing, now every 5 minutes and signed, and the bridge also checks them over HTTP under the same id, newest row winning. A disagreement between the two is a real signal (the process is alive but unreachable, or the reverse).
- **The `/status` HTML page stays,** rebuilt from the monitor results without the Tailwind CDN and glass styling.
- **No `websocket` entry in the example list** until the websocket service has `/health`.
- **A silent bridge is shown as DOWN.** On the status page, a window with rows but no `intel-bridge` row shows intel-bridge as DOWN, so a missing pulse is never read as "quiet".
- **The spec's local 30-minute run is replaced.** In its place: the `summarizeHealth` tests, plus the 30-minute check on the live status page in owner runbook step 3. A local run needs the whole stack (CMS, ClickHouse, Redis, both apps), which this machine can't hold at once.
- **Each FastAPI service commits its `openapi.json`, and the live docs are off in production.** The repo is public, so the spec isn't secret. Turning the routes off removes an interactive "try it out" console pointed at production, and stops advertising every endpoint to scanners. Strapi's documentation plugin is left as it is, by owner decision (2026-11-28).
- **An `intel_engine_tests` CI job is added.** intel-engine's tests currently run nowhere in CI. The job installs the full LangChain stack, so expect a few minutes per run on `main`.
