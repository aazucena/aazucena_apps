# Websocket service: realtime only

Delivers live events to the AZUCENA_LYTICS dashboard over Socket.IO. It does nothing else. Health checks belong to intel-bridge, which lists this service as `websocket` and polls `/health`.

The old heartbeat is removed: `src/heartbeat.ts`, `monitors.json` and `node-cron` are gone, and a test fails if they come back. The runbook below still holds the deploy, because the build that ships this removal must wait for intel-bridge's checks.

## Rooms

A visitor-facing event never reaches every client. `/emit` maps the event `type` to one room and delivers to that room only. The socket event name is always `telemetry_signal`.

| Event type                                                   | Room       |
| ------------------------------------------------------------ | ---------- |
| `telemetry_event`                                            | `visitors` |
| `system_integrity`                                           | `health`   |
| `ai_event`, `ai_trajectory`                                  | `ai`       |
| `music_playback`, `form_submission`, `easter_egg_completion` | `activity` |

Any other type is rejected with 400. The map lives in `src/channels.ts`.

## Connecting

Connections need a token. There is no anonymous mode.

1. The dashboard calls `GET /api/realtime/token` on analytics. It answers only to a same-origin request (`Sec-Fetch-Site: same-origin`, 403 otherwise; a missing header passes only under `next dev`) from a logged-in session (401 otherwise, 503 when `WS_TOKEN_SECRET` is unset). It returns `{ token, expiresAt, ttlMs }` with `Cache-Control: no-store`.
2. Only then does the client open Socket.IO, with `auth: { token }`. A 401 leaves it offline without opening a transport. Every reconnect fetches a fresh token first, with backoff from 1 s to 30 s.
3. The client emits `subscribe` with `{ rooms: [...] }` and gets `{ joined, rejected }` back. Only rooms the token carries can be joined.
4. `ttlMs - 60 s` after the token arrived (never sooner than 30 s), the client emits `auth:refresh` with a fresh token over the open socket. It times this from the token's lifetime, not `expiresAt`, because the browser's clock can differ from Vercel's. The server replies `{ ok: true, exp }` or `{ ok: false, reason }`, and leaves any room the new token no longer allows.

The token is `v1.<payload>.<signature>`. `payload` is base64url JSON `{"sub":"admin","rooms":[...],"iat":<s>,"exp":<s>}` and `exp = iat + 300`. `signature` is the base64url HMAC-SHA256 of the string `v1.<payload>`, keyed with `WS_TOKEN_SECRET`. The subject is always `admin` and the token carries all four rooms. The server disconnects a socket when its token expires.

Handshakes and messages are capped at 65,536 bytes (`maxHttpBufferSize`). CORS allows the origins in `WS_CORS_ORIGINS` and never `*`.

## HTTP endpoints

- `POST /emit`: internal broadcast. Needs the `x-internal-secret` header, compared with `crypto.timingSafeEqual` (401 on a mismatch). The body is capped at 65,536 bytes, counted as it streams (413 over the cap). It must be a JSON object whose `type` is in the room map (400 otherwise).
- `GET /health`: JSON `{"status":"UP","service":"websocket","uptime_s":<int>,"clients":<int>}`, where `clients` counts sockets that passed the token check. No auth.
- Everything else answers 404. The old `/status` page is gone.

## Shutdown

On `SIGTERM` or `SIGINT` the service disconnects every client (each sees `io server disconnect` and reconnects to the next instance), closes the server, and exits. After 8 s it drops remaining connections, and after 9 s it exits regardless, inside Railway's 10 s limit.

## Variables

| Variable             | Required            | Purpose                                                                     |
| -------------------- | ------------------- | --------------------------------------------------------------------------- |
| `WS_TOKEN_SECRET`    | outside development | Verifies connection tokens. Same value as on analytics.                     |
| `WS_INTERNAL_SECRET` | outside development | Guards `/emit`. Same value analytics' ingest route sends.                   |
| `WS_ENV`             | no                  | Defaults to `production`. Set `development` to run without the two secrets. |
| `WS_PORT` / `PORT`   | no                  | Listen port, default 3001. `WS_PORT` wins over Railway's injected `PORT`.   |
| `WS_CORS_ORIGINS`    | no                  | Comma list of allowed origins. Defaults to `http://localhost:3000`.         |

Without a required secret the service refuses to start, and the error names the variable (never its value). See `.env.example`.

## Tests

```bash
pnpm --filter @aazucena/websocket-bridge test
```

The suite covers the token, rooms, `/emit`, `/health`, the socket flow and shutdown. It opens local sockets only.

## Docker

The image builds from the repo root, because `pnpm deploy` needs the workspace lockfile:

```bash
docker build -f services/websocket/Dockerfile -t aazucena/websocket .
```

It is multi-stage on `node:22.23.4-alpine`, installs pnpm through corepack from `packageManager`, ships production dependencies only (`pnpm deploy --legacy --prod`), and runs as `USER node`.

## Owner runbook: switching production to this service

This joins the batched owner runbooks (combined order in `docs/next-release-backlog.md`). Step 1 comes before the first merge to `main` in any of them; the rest runs after intel-bridge's runbook (`services/intel-bridge/README.md`).

1. **Hold the websocket deploy before the first merge to `main`.** Whichever runbook reaches its merge first (ClickHouse step 5, intel-bridge step 6, or intel-engine step 2), turn off auto-deploy for the websocket service in Railway before that merge. If Railway auto-deploys it from `main`, any merge deploys it, and the new build removes the old watchdog, which must wait for the bridge's checks. Change no other websocket setting yet: in Railway, applying a staged change deploys the service. Leave auto-deploy off until step 5.
2. **Confirm intel-bridge, right after the merge.** Its runbook's `/status` check (step 7 there) must pass: every monitor UP except `websocket`, which reads DOWN until this service's own deploy because the running service predates `/health`. Change nothing on the websocket service until it passes.
3. **Prepare the values and set analytics' variables on Vercel.** Setting a Vercel variable doesn't deploy; step 5 redeploys analytics.
   - `WS_TOKEN_SECRET` is new: generate it with `openssl rand -hex 32`. Set it on analytics (Vercel) now, and on the websocket service in step 4.
   - `WS_INTERNAL_SECRET` is not new: analytics' ingest route already sends it as `x-internal-secret`, and the running websocket service checks it. Keep the existing value on both sides. Only if one side lacks it, generate one and set it on both (Vercel now, Railway in step 4).
   - The service needs a public Railway domain (Settings, Networking). `NEXT_PUBLIC_WS_SERVER` and `WS_URL` are built from it. If the service has none yet, generate it in step 4 with the other changes and set these two variables after that.
   - `NEXT_PUBLIC_WS_SERVER`: the public URL (`https://<websocket-public-host>`). It is baked in at build time, and `RealtimeStatus` renders nothing while it is unset, so the `OK LIVE` check can't pass without it.
   - `WS_URL`: the public `/emit` URL (`https://<websocket-public-host>/emit`). Vercel can't reach `websocket.railway.internal`.
4. **Make every websocket setting change in one batch; applying it is the deploy.**
   - Variables: `WS_TOKEN_SECRET` (from step 3), `WS_INTERNAL_SECRET` (only if step 3 made a new one), `WS_CORS_ORIGINS` set to the analytics origin only (scheme and host, no trailing slash, for example `https://analytics.example.com`; Socket.IO compares origins by exact string). Leave `WS_ENV` unset.
   - Port: intel-bridge polls `http://websocket.railway.internal:3001/health`. Railway injects `PORT`, so set `WS_PORT=3001` (it wins over `PORT`), or change the monitor URL in intel-bridge's `MONITORS` to the port the service uses. Point the public domain's target port at the same port.
   - Source: root directory `/`, Dockerfile path `services/websocket/Dockerfile`, watch paths `services/websocket/**` and `pnpm-lock.yaml`, so merges that don't touch the service don't redeploy it.
   - Healthcheck path `/health`. The old `/status` page no longer exists, so a healthcheck left on `/status` fails the deploy.
   - Apply the batch. That deploys the websocket.
5. **Redeploy analytics** once the websocket deploy is live, so it picks up the variables from step 3. Redeploying earlier would show `OFFLINE` against the old service in between. You can turn the websocket's auto-deploy back on afterwards; the watch paths keep unrelated merges from deploying it.
6. **Check after the deploy.**
   - `/health` answers.
   - The dashboard header shows `OK LIVE`.
   - The status page lists `websocket` as UP. Wait one check interval (up to 5 minutes) before judging it. It must turn UP; that is the final check.
