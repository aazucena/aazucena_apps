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

1. The dashboard calls `GET /api/realtime/token` on analytics. It answers only to a logged-in session (401 otherwise, 503 when `WS_TOKEN_SECRET` is unset) and sends `Cache-Control: no-store`.
2. The client opens Socket.IO with `auth: { token }`.
3. The client emits `subscribe` with `{ rooms: [...] }` and gets `{ joined, rejected }` back. Only rooms the token carries can be joined.
4. About 60 s before expiry, the client emits `auth:refresh` with a fresh token over the open socket. The server replies `{ ok: true, exp }` or `{ ok: false, reason }`, and leaves any room the new token no longer allows.

The token is `v1.<payload>.<signature>`. `payload` is base64url JSON `{"sub":"admin","rooms":[...],"iat":<s>,"exp":<s>}` and `exp = iat + 300`. `signature` is the base64url HMAC-SHA256 of the string `v1.<payload>`, keyed with `WS_TOKEN_SECRET`. The subject is always `admin` and the token carries all four rooms. The server disconnects a socket when its token expires.

Handshakes and messages are capped at 65,536 bytes (`maxHttpBufferSize`). CORS allows the origins in `WS_CORS_ORIGINS` and never `*`.

## HTTP endpoints

- `POST /emit`: internal broadcast. Needs the `x-internal-secret` header, compared with `crypto.timingSafeEqual` (401 on a mismatch). The body is capped at 65,536 bytes, counted as it streams (413 over the cap). It must be a JSON object whose `type` is in the room map (400 otherwise).
- `GET /health`: JSON `{"status":"UP","service":"websocket","uptime_s":<int>,"clients":<int>}`. No auth.
- Everything else answers 404. The old `/status` page is gone.

## Shutdown

On `SIGTERM` or `SIGINT` the service disconnects every client (each sees `io server disconnect` and reconnects to the next instance), closes the server, and exits. After 8 s it drops remaining connections, and after 9 s it exits regardless, inside Railway's 10 s limit.

## Variables

| Variable             | Required            | Purpose                                                                     |
| -------------------- | ------------------- | --------------------------------------------------------------------------- |
| `WS_TOKEN_SECRET`    | outside development | Verifies connection tokens. Same value as on analytics.                     |
| `WS_INTERNAL_SECRET` | outside development | Guards `/emit`. Same value analytics' ingest route sends.                   |
| `WS_ENV`             | no                  | Defaults to `production`. Set `development` to run without the two secrets. |
| `WS_PORT` / `PORT`   | no                  | Listen port, default 3001.                                                  |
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

This joins the batched owner runbooks and runs after intel-bridge's (`services/intel-bridge/README.md`), except step 1, which comes before that runbook's merge.

1. **Hold the websocket deploy first, before the intel-bridge runbook's merge to `main`.** If Railway auto-deploys the websocket from `main`, that merge would deploy it. In Railway, turn off auto-deploy for the websocket service before the merge and before you change any of its settings. A settings change can trigger a build, and the new build removes the old watchdog (Task 9 of the plan), which must not happen before the bridge's checks are live. Leave auto-deploy off until step 7.
2. **Generate two secrets** (`openssl rand -hex 32` each).
   - `WS_TOKEN_SECRET`: set it on the websocket service (Railway) and on analytics (Vercel).
   - `WS_INTERNAL_SECRET`: set it on the websocket service and on analytics. It must equal the value analytics already sends from the ingest route, so reuse that value.
   - Leave `WS_ENV` unset in production.
3. **Set the two analytics URLs on Vercel.**
   - `NEXT_PUBLIC_WS_SERVER`: the websocket service's public URL. It is baked in at build time, and `RealtimeStatus` renders nothing while it is unset, so the `OK LIVE` check can't pass without it.
   - `WS_URL`: the public `/emit` URL (for example `https://<websocket-public-host>/emit`). Vercel can't reach `websocket.railway.internal`.
   - Analytics must be redeployed after any of its variables change. Redeploy it after the websocket is live (step 7), so the dashboard doesn't show `OFFLINE` against the old service in between.
4. **Set `WS_CORS_ORIGINS`** on the websocket service to the analytics origin only: scheme and host, no trailing slash (for example `https://analytics.example.com`). Socket.IO compares origins by exact string.
5. **Point the Railway service at the new build.** Root directory `/`, Dockerfile path `services/websocket/Dockerfile`. Set the healthcheck path to `/health`. The old `/status` page no longer exists, so a healthcheck left on `/status` fails the deploy.
6. **Confirm intel-bridge first.** Its runbook's `/status` check (step 7 there) must pass: every monitor UP except `websocket`, which reads DOWN until this service's own deploy because the running service predates `/health`. Don't deploy before that.
7. **Deploy the websocket, then redeploy analytics.** Trigger the websocket deploy by hand, then redeploy analytics so it picks up the variables from step 3. You can turn auto-deploy back on afterwards.
8. **Check after the deploy.**
   - `/health` answers.
   - The dashboard header shows `OK LIVE`.
   - The status page lists `websocket` as UP. Wait one check interval (up to 5 minutes) before judging it. It must turn UP; that is the final check.
