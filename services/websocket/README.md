# Websocket service: realtime only

Delivers live events to the AZUCENA_LYTICS dashboard over Socket.IO. It does nothing else. Health checks belong to intel-bridge, which lists this service as `websocket` and polls `/health`.

Heartbeat removal is pending. `src/heartbeat.ts`, `monitors.json` and `node-cron` still run until the watchdog removal ships (see the runbook below for why that waits).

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

This joins the batched owner runbooks and runs after intel-bridge's (`services/intel-bridge/README.md`).

1. **Generate two secrets** (`openssl rand -hex 32` each).
   - `WS_TOKEN_SECRET`: set it on the websocket service (Railway) and on analytics (Vercel).
   - `WS_INTERNAL_SECRET`: set it on the websocket service and on analytics. It must equal the value analytics already sends from the ingest route, so reuse that value.
   - Leave `WS_ENV` unset in production.
2. **Set `WS_CORS_ORIGINS`** on the websocket service to the analytics origin only (for example `https://analytics.example.com`).
3. **Point the Railway service at the new build.** Root directory `/`, Dockerfile path `services/websocket/Dockerfile`. Set the healthcheck path to `/health`. The old `/status` page no longer exists, so a healthcheck left on `/status` fails the deploy.
4. **Hold the websocket deploy until intel-bridge is confirmed.** Deploy only after the intel-bridge runbook's 30-minute status check passes. If Railway auto-deploys the websocket from `main`, turn that off until then. This deploy also removes the old watchdog (Task 9 of the plan), and that must not happen before the bridge's checks are live.
5. **Check after the deploy.**
   - `/health` answers.
   - The dashboard header shows `OK LIVE`.
   - The status page lists `websocket` as UP.
