# intel-bridge

A small FastAPI service with two jobs: it forwards pulses from other services to the analytics ingest route, and it **owns health**. Every 5 minutes it checks every service on one list and reports each one to the status page under one canonical name. The websocket service does realtime only once the websocket plan removes its old heartbeat.

## 🚀 Role

- **Health owner.** Checks the services in `MONITORS` every `HEARTBEAT_INTERVAL` seconds (default 300) and forwards one `system_integrity` row per service, plus its own row as `intel-bridge`. A failed check is reported as DOWN, never skipped, so a missing row on the status page can only mean the bridge itself is down.
- **Pulse forwarding.** Accepts signed pulses from the CMS and intel-engine and forwards them. A forward counts only when the ingest route accepts it; a rejection or network error is counted and logged with its cause.

## 📡 Endpoints

| Route                                  | What it does                                                                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `POST /pulse/health`                   | A service reports its own health. `service` must be a canonical id, `status` is UP, DEGRADED or DOWN. Needs `X-Bridge-Secret`. |
| `POST /pulse/ai`                       | One AI inference (tokens, latency, model), forwarded as an `ai_event`. Needs `X-Bridge-Secret`.                                |
| `GET /health`                          | JSON: uptime, forward counters, time of the last cycle, and each monitor's status and latency.                                 |
| `GET /status`                          | The same as a small HTML page (no external requests).                                                                          |
| `GET /docs`, `/redoc`, `/openapi.json` | Live API docs, **development only**.                                                                                           |

The public pages show status and latency only. Check messages carry internal hostnames and raw errors, so they go to the logs and to ClickHouse (read through the analytics dashboard, behind its login).

## 📜 API contract

`openapi.json` is the contract the callers code against. It is generated, never edited by hand:

```bash
.venv/bin/python export_openapi.py
```

`tests/test_openapi.py` fails when it no longer matches the app, so a route change and its contract change land in the same commit.

## 🩺 The monitor list

`MONITORS` is a JSON array, one object per service. `monitors.example.json` is the readable version; `.env.example` holds the same list on one line.

| Field              | Meaning                                                                                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | A canonical id from `service-ids.json`: `cms`, `clickhouse`, `redis`, `intel-engine`, `portfolio`, `analytics`, `websocket`. (`intel-bridge` reports itself and is never listed.) |
| `check`            | `http` (a 2xx answer is UP), `http_json` (2xx, and the body's `status` field wins when it is DEGRADED or DOWN), `redis` (ping), `clickhouse` (ping).                              |
| `url`              | For `http` and `http_json`.                                                                                                                                                       |
| `host`, `port`     | For `redis` (port 6379 by default) and `clickhouse` (8123).                                                                                                                       |
| `timeout_s`        | Optional, above 0 and at most 30; default 5. A check that doesn't answer in time is DOWN.                                                                                         |
| `expect_migration` | `clickhouse` only, for example `V010`. Applied migrations below it make ClickHouse DEGRADED ("pending migrations"); no migration record at all reads "run migrate.sh adopt".      |

**Status rules.** An answer slower than 2 s is DEGRADED. Errors, timeouts and non-2xx answers are DOWN. The bridge refuses to start on an unknown id, a duplicate, an unknown field (so a typo like `timout_s` fails loudly) or a bad target, and the message names the entry.

Passwords never go in `MONITORS`: the checks read `REDIS_PASSWORD`, `CLICKHOUSE_USER` (default `dashboard_viewer`, read-only) and `CLICKHOUSE_PASSWORD`.

## 🔑 Settings

Every variable is in `.env.example`. Outside development (`BRIDGE_ENV` unset), `BRIDGE_INBOUND_SECRET`, `INTERNAL_INGEST_URL`, `INGESTION_SECRET_KEY` and a non-empty `MONITORS` are required, and a deploy missing any of them stops at startup with the names in its log.

## 🧪 Tests

```bash
cd services/intel-bridge
uv venv -p 3.11 .venv
uv pip install -p .venv/bin/python -r requirements.txt -r requirements-dev.txt
.venv/bin/pytest -q
```

No test reaches the network: HTTP checks run through `httpx.MockTransport`, Redis and ClickHouse through fakes. `tests/test_reporters.py` reads the CMS cron, intel-engine and the analytics routes and fails if any of them reports a name that isn't canonical. CircleCI runs the suite on `main` (`intel_bridge_tests`).

## 🧭 Owner runbook: switching production to this bridge

1. **Pick one secret value.** Set it as `INTEL_BRIDGE_SECRET` on the CMS service (Railway) and on intel-engine, and deploy both. The bridge running today either has no secret (and accepts anything) or already checks the same value, so nothing breaks in between.
2. **Configure and deploy intel-bridge.** On its Railway service set `BRIDGE_INBOUND_SECRET` (the same value), `MONITORS` (from the example, with the real private hostnames and the analytics app's URL in place of `analytics.example.com`), `HEARTBEAT_INTERVAL=300`, `CLICKHOUSE_USER=dashboard_viewer` and its password, `INTERNAL_INGEST_URL` and `INGESTION_SECRET_KEY`. Leave `BRIDGE_ENV` unset. Deploy. If anything required is missing, the deploy log names it and the service doesn't start.
3. **Watch the public status page for 30 minutes.** Every service appears under its canonical name, and the overall status reads OPERATIONAL. The bridge's own `/status` page shows the same checks.
4. **Only then remove the websocket heartbeat** (the websocket plan, its open item 1). Until then the old heartbeat keeps reporting under the old names, which the status page folds into the canonical ones.
5. **When a ClickHouse migration ships,** raise `expect_migration` in `MONITORS` to match. A test compares the example list with the latest migration file.
