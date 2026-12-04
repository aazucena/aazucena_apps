# intel-bridge

A small FastAPI service with two jobs: it forwards pulses from other services to the analytics ingest route, and it **owns health**. Every 5 minutes it checks every service on one list and reports each one to the status page under one canonical name. The websocket service does realtime only once the websocket plan removes its old heartbeat.

## 🚀 Role

- **Health owner.** Checks the services in `MONITORS` every `HEARTBEAT_INTERVAL` seconds (default 300) and forwards one `system_integrity` row per service, plus its own row as `intel-bridge`. A failed check is reported as DOWN, never skipped, so a missing row on the status page can only mean the bridge itself is down.
- **Pulse forwarding.** Accepts signed pulses from the CMS and intel-engine and forwards them. A forward counts only when the ingest route accepts it; a rejection or network error is counted and logged with its cause.

## 📡 Endpoints

| Route                                  | What it does                                                                                                                                                                |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /pulse/health`                   | A service reports its own health. `service` must be a canonical id, `status` is UP, DEGRADED or DOWN. Needs `X-Bridge-Secret`.                                              |
| `POST /pulse/ai`                       | One AI inference (tokens, latency, model), forwarded as an `ai_event`. Needs `X-Bridge-Secret`.                                                                             |
| `GET /health`                          | JSON: uptime, forward counters, time of the last cycle, and each monitor's status and latency. `status` is DEGRADED when forwards fail and none succeeded in two intervals. |
| `GET /status`                          | The same as a small HTML page (no external requests).                                                                                                                       |
| `GET /docs`, `/redoc`, `/openapi.json` | Live API docs, **development only**.                                                                                                                                        |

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

The order keeps every caller accepted and every pulse delivered, whether Railway deploys these services on merge or by hand.

**Before the merge** (the running code ignores the new variables, so nothing changes yet):

1. **Choose the secret.** If the bridge on Railway already has `BRIDGE_INBOUND_SECRET`, reuse that value: intel-engine's health pulse already sends it. Only if it has none, generate a new one.
2. **Give the callers the bridge's address and the secret.** On the CMS and on intel-engine (Railway), set `INTEL_BRIDGE_URL` to the bridge's private URL (`http://<bridge-service>.railway.internal:<port>`) and `INTEL_BRIDGE_SECRET` to the value from step 1. Both default to a Docker hostname, so without `INTEL_BRIDGE_URL` their pulses go nowhere.
3. **Give the bridge its new settings,** all except the secret: `MONITORS` (from the example, with the real private hostnames, ports and the analytics app's URL in place of `analytics.example.com`), `HEARTBEAT_INTERVAL=300`, `CLICKHOUSE_USER=dashboard_viewer` and its password, `CLICKHOUSE_SECURE=false` (the private network speaks plain HTTP on 8123), and check that `INTERNAL_INGEST_URL` and `INGESTION_SECRET_KEY` are set. Leave `BRIDGE_ENV` unset.

**The merge:**

4. **If step 1 made a new secret, set `BRIDGE_INBOUND_SECRET` on the bridge right before merging.** The old CMS cron and old intel-engine telemetry send no header, so until their new versions are live (a few minutes) their pulses get 401 and those minutes of AI telemetry are lost. With a reused secret there is no gap.
5. **Turn off automatic deploys on the websocket service (Railway),** unless an earlier runbook's merge already did (step 1 of `services/websocket/README.md`). The merge must not deploy it: that build removes the old heartbeat before the bridge's checks are live. Change no other websocket setting: applying a staged change in Railway deploys it. The websocket runbook deploys it after this runbook's check in step 7.
6. **Merge to `main`.** Railway deploys the CMS, intel-engine and the bridge (if they deploy by hand, deploy the CMS and intel-engine first, then the bridge). Vercel deploys analytics, whose status page now shows a silent bridge as DOWN, so the new bridge should be live within minutes. If a setting is missing, the bridge's deploy log names it and the service doesn't start.

**After the merge:**

7. **Check the bridge's own `/status` page:** every monitor UP except `websocket`. Expect `websocket` DOWN until its own deploy (the running service predates `/health`, and its runbook in `services/websocket/README.md` waits for this check); judge every other monitor. That page is the source of truth. On the public status page every service appears under its canonical name. While the websocket heartbeat still runs, its rows for `clickhouse`, `portfolio` and `intel-bridge` share the canonical names and mark anything over 500 ms DEGRADED, so the public page can read "Degraded Performance" for a few minutes after each of its pulses. Judge by the bridge's page, not by that.
8. **The websocket heartbeat goes with the websocket deploy.** Don't remove it here: the deploy in the websocket runbook (`services/websocket/README.md`) removes it, after the check in step 7 passes. Then continue.
9. **When a ClickHouse migration ships,** raise `expect_migration` in `MONITORS` to match. A test compares the example list with the latest migration file.

**Two reporters for one service.** The CMS cron and intel-engine report themselves, and the bridge also checks them over HTTP, under the same id; the newest row wins. If the `cms` or `intel-engine` row alternates between UP and DOWN, the process is alive but the bridge can't reach it over HTTP: a real partial outage.
