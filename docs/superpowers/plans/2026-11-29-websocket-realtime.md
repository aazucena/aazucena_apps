# Websocket Realtime: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The websocket service does realtime delivery only, and every listener is someone you've let in:

- Only a logged-in dashboard session can listen.
- Events go to rooms, never to everyone.
- `/emit` is locked down.
- The dashboard shows whether its live feed is really live.
- The container is reproducible and runs as non-root.
- The old health watchdog is removed (deployed only after intel-bridge is confirmed live).

**Architecture:**

- **The server.** `services/websocket` becomes a small factory, `createRealtimeServer(config)`. It provides `/emit`, `/health` and Socket.IO with token auth and rooms, plus a thin `index.ts` that reads the environment and handles shutdown.
- **Tokens.** The analytics app signs short-lived HMAC tokens (`GET /api/realtime/token`, logged-in session only), and the service verifies them. Both sides pin one golden test vector, so the format can't drift.
- **The client.** `SocketProvider` moves into the logged-in dashboard. It reconnects forever with backoff, refreshes its token before expiry, closes on logout, and feeds a header status indicator.

**Tech Stack:** Node 22 (`node:22.23.4-alpine`), TypeScript, Socket.IO 4.8, vitest, `tsx` (dev), pnpm workspace (`pnpm deploy` in Docker); Next.js 16 (analytics), `@aazucena/ui`, Sentry.

**Spec:** `docs/features/websocket-realtime.md`, including "Decisions after the builder check" 1–5.

## Global Constraints

- **Token:**
  - Format: `v1.<payload>.<signature>`. `payload` is base64url JSON `{"sub":"admin","rooms":[…],"iat":<s>,"exp":<s>}`. `signature` is base64url HMAC-SHA256 over the string `v1.<payload>`, keyed with `WS_TOKEN_SECRET`.
  - Lifetime: `exp = iat + 300`.
  - The subject is always `admin`, and the token carries every room (spec decision 3).
- **Rooms:** `visitors`, `health`, `ai`, `activity`. Event types map to rooms like this:

  | Event type                                                   | Room       |
  | ------------------------------------------------------------ | ---------- |
  | `telemetry_event`                                            | `visitors` |
  | `system_integrity`                                           | `health`   |
  | `ai_event`, `ai_trajectory`                                  | `ai`       |
  | `music_playback`, `form_submission`, `easter_egg_completion` | `activity` |

  Any other type is rejected. The socket event name stays `telemetry_signal`.

- **`/emit`:**
  - It needs `x-internal-secret`, compared with `crypto.timingSafeEqual`.
  - The body is capped at 65,536 bytes, counted as it streams. Over the cap is a 413.
  - The body must be a JSON object whose `type` is in the map; otherwise 400.
- **Startup:** `WS_INTERNAL_SECRET` and `WS_TOKEN_SECRET` are required unless `WS_ENV=development`. Without them the service refuses to start, and the error names the variable. `WS_ENV` defaults to `production`.
- **CORS:** only the analytics origin (`WS_CORS_ORIGINS`, comma list), and never `*`.
- **Client reconnect:** infinite attempts, starting at 1 s, capped at 30 s, randomization 0.5. Each attempt fetches a fresh token. A server-side disconnect (`io server disconnect`) also schedules a reconnect. The token refreshes 60 s before `exp`.
- **Connection states:** `connecting` (● info), `live` (OK success), `reconnecting` (◆ warning), `offline` (▲ alert). Use Avra tokens and `@aazucena/ui` components only (the analytics token guard rejects stock palette classes).
- **`/health`:** JSON `{"status":"UP","service":"websocket","uptime_s":<int>,"clients":<int>}`. Canonical health id `websocket`.
- **Container:**
  - `node:22.23.4-alpine`, multi-stage, built with `pnpm deploy --filter @aazucena/websocket-bridge --prod` from the repo root.
  - Runs as `USER node`, with `CMD ["node", "dist/index.js"]`.
- **Shutdown:** on `SIGTERM`, stop accepting connections, disconnect clients, then exit within 10 s.
- **The old watchdog's removal ships only after intel-bridge is confirmed on the status page** (spec decision 1). The runbook enforces the order; owner runbooks run together at the end of the next-release work.
- **Repo rules:**
  - One concern per commit, staging explicit paths. Emoji subjects under 100 characters.
  - No AI attribution. Never push.
  - Never stage `apps/cms/src/extensions/documentation/documentation/1.0.0/full_documentation.json`.
  - No `next build` locally.
  - No real secrets in tests or examples.

## Review Focus

1. **A token expires while the dashboard sits open.** The live feed refreshes its token before expiry, and stays live without a reconnect or anything the user has to do. Tasks 3 and 7 test this.
2. **The service restarts or deploys.** Clients are disconnected by the server, which Socket.IO does not retry on its own. They reconnect by themselves, and the indicator goes from reconnecting back to live. Tasks 5 and 7 test this.
3. **The session ends** (logout in another tab, or cookie expiry). The token route answers 401, the indicator shows offline, and retries back off to the 30 s cap rather than hammering. No socket stays open. Task 7 tests this.
4. **`/emit` bodies right at the cap:** exactly 65,536 bytes is accepted, 65,537 is a 413, and a chunked body with no `Content-Length` is capped the same way. Task 4 tests this.
5. **A client subscribes to a room its token doesn't list, or an unknown room** (`admin`, `""`). The ack lists it as rejected, and nothing from it ever arrives. Task 3 tests this.

## Files

| File                                                                                    | Responsibility                                                                          |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `services/websocket/src/config.ts`                                                      | `loadConfig(env)`: secrets, CORS, port, refusal outside development                     |
| `services/websocket/src/token.ts`                                                       | `verifyToken(token, secret, nowS)`                                                      |
| `services/websocket/src/channels.ts`                                                    | `ROOMS`, `CHANNEL_BY_TYPE`, `channelFor(type)`                                          |
| `services/websocket/src/server.ts`                                                      | `createRealtimeServer(config)`: HTTP routes, Socket.IO, auth middleware, rooms, refresh |
| `services/websocket/src/index.ts`                                                       | reads the environment, starts the server, `SIGTERM` handling                            |
| `services/websocket/test/*.test.ts`                                                     | vitest unit and integration tests (real `socket.io-client`)                             |
| `services/websocket/Dockerfile`, `compose.yml`, `package.json`, `vitest.config.ts`      | build and run                                                                           |
| `apps/analytics/src/lib/realtime-token.ts` (+ test)                                     | `signRealtimeToken(secret, nowMs)`                                                      |
| `apps/analytics/src/app/api/realtime/token/route.ts` (+ test)                           | the session-only token route                                                            |
| `apps/analytics/src/providers/SocketProvider.tsx`, `src/lib/realtime-state.ts` (+ test) | the connection lifecycle and states                                                     |
| `apps/analytics/src/components/common/RealtimeStatus.tsx`                               | the header indicator                                                                    |
| `services/intel-bridge/monitors.example.json` and tests                                 | the `websocket` monitor                                                                 |

---

### Task 1: A testable service with config, `/health` and no HTML page

**Files:**

- Create:
  - `services/websocket/src/config.ts`, `src/channels.ts`, `src/server.ts`
  - `vitest.config.ts`, `test/config.test.ts`, `test/health.test.ts`
- Modify:
  - `services/websocket/src/index.ts`. It keeps importing `./heartbeat` until Task 9.
  - `services/websocket/package.json`:
    - add `vitest`, `socket.io-client`, `tsx` (dev);
    - `@types/node` `^22`;
    - drop `ts-node`;
    - scripts `"dev": "tsx watch src/index.ts"` and `"test": "vitest run"`.
  - The root `pnpm-lock.yaml`, via `pnpm install`.
- Delete: `services/websocket/src/bridge.ts`. Its routes move into `server.ts`.

**Interfaces:**

- Produces:
  - `type Config = { env: string; port: number; internalSecret: string; tokenSecret: string; corsOrigins: string[] }`.
  - `class ConfigError extends Error`.
  - `loadConfig(env: NodeJS.ProcessEnv): Config`: `port` from `WS_PORT`, then `PORT`, default 3001; `corsOrigins` from `WS_CORS_ORIGINS`, default `http://localhost:3000`.
  - `ROOMS = ['visitors', 'health', 'ai', 'activity'] as const`, `type Room`, `CHANNEL_BY_TYPE: Record<string, Room>`, `channelFor(type: unknown): Room | null`.
  - `createRealtimeServer(config: Config): { httpServer: http.Server; io: Server; listen(port?: number): Promise<number>; close(): Promise<void> }`. `listen` returns the bound port; `0` picks a free one.

**Rules:**

- `GET /health` returns the JSON in Global Constraints.
- Every other route except `POST /emit` answers 404, including `/`. The old `/status` page with its Tailwind CDN script and the `/` redirect are removed.
- In this task `/emit` keeps today's behaviour, moved into `server.ts` with the factory's `io`. Task 4 replaces it.

- [ ] **Step 1: Write the failing tests**

```ts
// test/config.test.ts
it('refuses to start in production without either secret', () => {
  expect(() => loadConfig({})).toThrow(/WS_INTERNAL_SECRET/);
  expect(() => loadConfig({ WS_INTERNAL_SECRET: 'a' })).toThrow(/WS_TOKEN_SECRET/);
});
it('names every missing secret at once'); // both names in one message
it('allows no secrets in development'); // { WS_ENV: 'development' } -> internalSecret ''
it('reads port and cors origins'); // WS_PORT=4100, WS_CORS_ORIGINS='https://a.test, https://b.test'
// test/health.test.ts  (createRealtimeServer(devConfig).listen(0); fetch)
it('answers /health with status, service, uptime and client count');
it('answers 404 for / and /status');
// test/channels.test.ts
it('maps every ingest type to its room and rejects others'); // telemetry_event->visitors ... ; 'unknown' and 42 -> null
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm --filter @aazucena/websocket-bridge test`
Expected: FAIL (the modules don't exist).

- [ ] **Step 3: Implement it, and run `pnpm install` at the repo root so the lockfile updates**

- [ ] **Step 4: Run the tests and the type-check**

Run: `pnpm --filter @aazucena/websocket-bridge test && pnpm --filter @aazucena/websocket-bridge exec tsc --noEmit`
Expected: all pass, 0 errors.

- [ ] **Step 5: Commit**

```bash
git add services/websocket/{package.json,vitest.config.ts,src/config.ts,src/channels.ts,src/server.ts,src/index.ts,src/bridge.ts,test} pnpm-lock.yaml
git commit -m "♻️ refactor(websocket): a testable server with config, json health and no html page"
```

### Task 2: One token format, signed by analytics and verified by the service

**Files:**

- Create: `services/websocket/src/token.ts`, `services/websocket/test/token.test.ts`, `apps/analytics/src/lib/realtime-token.ts`, `apps/analytics/src/lib/realtime-token.test.ts`

**Interfaces:**

- Produces:
  - In the service:
    - `class TokenError extends Error { reason: 'malformed' | 'signature' | 'expired' | 'subject' }`.
    - `verifyToken(token: unknown, secret: string, nowS: number): { sub: 'admin'; rooms: Room[]; iat: number; exp: number }`. Unknown room names are dropped from `rooms`.
  - In analytics:
    - `REALTIME_ROOMS = ['visitors', 'health', 'ai', 'activity'] as const`.
    - `TOKEN_TTL_S = 300`.
    - `signRealtimeToken(secret: string, nowMs: number): { token: string; expiresAt: number }`. `expiresAt` is epoch milliseconds.

**Rules:**

- **Signature check:** compare with `crypto.timingSafeEqual` on equal-length buffers. A length mismatch is a `signature` error.
- **Expiry:** `exp <= nowS` is `expired`.
- **Subject:** `sub` must be `admin`.
- **Golden vector:**
  - The secret `test-secret`, signed at `nowMs = 1700000000000`, yields one exact token string.
  - Both test files hold that same literal.
  - Generate it once with the analytics signer, paste it into both tests, and say in each test that the other side pins it too.

- [ ] **Step 1: Write the failing tests**

```ts
// both files
const GOLDEN = '<v1.… string produced by signRealtimeToken("test-secret", 1700000000000)>';
// analytics
it('signs the golden vector'); // signRealtimeToken('test-secret', 1700000000000).token === GOLDEN
it('expires five minutes after issue'); // expiresAt === 1700000300000
it('carries every room and the admin subject');
// websocket
it('verifies the golden vector'); // verifyToken(GOLDEN, 'test-secret', 1700000100) -> rooms all four
it('rejects a wrong secret as signature');
it('rejects an expired token'); // nowS 1700000300 -> expired
it('rejects garbage, two parts, bad base64 and non-objects as malformed');
it('rejects another subject'); // re-signed payload with sub 'guest'
it('drops unknown rooms');
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm --filter @aazucena/websocket-bridge test && pnpm --filter analytics test`
Expected: FAIL (the modules don't exist).

- [ ] **Step 3: Implement both, then generate and paste the golden literal**

- [ ] **Step 4: Run both suites**

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add services/websocket/src/token.ts services/websocket/test/token.test.ts apps/analytics/src/lib/realtime-token.ts apps/analytics/src/lib/realtime-token.test.ts
git commit -m "🔒 feat(websocket): a short-lived signed token shared by analytics and the service"
```

### Task 3: Only token holders connect, and they hear only the rooms they join

**Files:**

- Modify: `services/websocket/src/server.ts`
- Create: `services/websocket/test/socket.test.ts`. These are integration tests: a real server on port 0 and real `socket.io-client` sockets.

**Interfaces:**

- Consumes: `verifyToken`, `ROOMS` (Tasks 1–2); `config.tokenSecret`.
- Produces the socket protocol:
  - **Handshake:** `auth: { token }`.
  - **`subscribe`:** client to server, sending `{ rooms: string[] }`, with an ack `{ joined: Room[]; rejected: string[] }`.
  - **`auth:refresh`:** client to server, sending `{ token }`, with an ack `{ ok: true; exp: number } | { ok: false; reason: string }`.
  - **`telemetry_signal`:** server to client, delivered to rooms only.

**Rules:**

- **The `io.use` middleware** verifies `socket.handshake.auth.token`. On failure it calls `next(new Error('unauthorized'))`. On success it stores `rooms` and `exp` in `socket.data`.
- **Expiry timer:** each socket gets one, at `exp - now`. When it fires, the server disconnects the socket (`socket.disconnect(true)`).
- **`auth:refresh`** verifies the new token, then updates `rooms` and `exp` and reschedules the timer. A bad token leaves the socket as it was, with `ok: false`.
- **`subscribe`** joins only rooms in `socket.data.rooms`. Everything else is listed as `rejected`.
- **A connection with no `subscribe`** joins no room, so it hears nothing.

- [ ] **Step 1: Write the failing tests**

```ts
it('rejects a connection without a token'); // connect_error 'unauthorized'
it('rejects an expired or wrongly signed token');
it('joins allowed rooms and rejects unknown or disallowed ones'); // subscribe ['health','admin',''] -> joined ['health'], rejected ['admin','']
it('delivers a room event only to its subscribers'); // io.to('visitors').emit(...) reaches the visitors client, not the health client
it('disconnects a socket when its token expires'); // token exp = now+1 s; fake timers or a 1 s wait
it('keeps a socket alive past expiry after a successful refresh');
it('rejects a refresh with a bad token and keeps the old expiry');
```

Mint tokens in the tests with a small helper that signs the Global Constraints format with the test secret. Don't import analytics.

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm --filter @aazucena/websocket-bridge test`
Expected: FAIL. The connection is accepted without a token.

- [ ] **Step 3: Implement the middleware, the timer, `subscribe` and `auth:refresh`**

- [ ] **Step 4: Run the suite**

Expected: all pass, with no open handles: close every client and the server in `afterEach`.

- [ ] **Step 5: Commit**

```bash
git add services/websocket/src/server.ts services/websocket/test/socket.test.ts
git commit -m "🔒 feat(websocket): token-only connections, room subscriptions and token refresh"
```

### Task 4: A locked-down `/emit` that sends each event to one room

**Files:**

- Modify: `services/websocket/src/server.ts`
- Create: `services/websocket/test/emit.test.ts`

**Interfaces:**

- Consumes: `channelFor` (Task 1), `config.internalSecret`.
- Produces: `POST /emit`, answering:
  - **200** `OK` after `io.to(channelFor(body.type)).emit('telemetry_signal', body)`;
  - **401** for a missing or wrong secret;
  - **413** over 65,536 bytes;
  - **400** for invalid JSON, a non-object body, or an unknown type.

**Rules:**

- **Secret:** compare with `timingSafeEqual` over equal-length buffers. A missing header or a length mismatch is a 401. In development with an empty secret, the check passes; that's the only open case.
- **Size cap:** count bytes as chunks arrive and stop reading at the cap, answering 413 and destroying the request. Don't trust `Content-Length` alone.

- [ ] **Step 1: Write the failing tests**

```ts
it('refuses a missing, wrong or different-length secret'); // 401 each
it('accepts exactly 65,536 bytes and refuses 65,537'); // pad a valid event's field to the exact size
it('caps a chunked body with no content-length'); // http.request, write chunks, no length header -> 413
it('refuses invalid json, arrays and unknown types'); // 400 each
it('sends a visitors event only to the visitors room'); // two subscribed clients; only one receives telemetry_signal
it('maps every ingest type to its room'); // table over CHANNEL_BY_TYPE
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm --filter @aazucena/websocket-bridge test`
Expected: FAIL. Today the endpoint broadcasts to everyone and has no cap.

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the suite**

Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add services/websocket/src/server.ts services/websocket/test/emit.test.ts
git commit -m "🔒 fix(websocket): emit to one room only, with a constant-time secret and a size cap"
```

### Task 5: A reproducible non-root container and a graceful shutdown

**Files:**

- Modify:
  - `services/websocket/src/index.ts`
  - `services/websocket/Dockerfile`
  - `services/websocket/compose.yml`: `build.context: ../..` and `dockerfile: services/websocket/Dockerfile`.
- Create: `services/websocket/test/shutdown.test.ts`, `services/websocket/.dockerignore` if the root one doesn't cover `node_modules` and `dist`.

**Interfaces:**

- Consumes: `createRealtimeServer`, `loadConfig`.
- Produces: `close()` (from Task 1), which completes within 10 s and disconnects every socket. `index.ts` calls it on `SIGTERM` and `SIGINT`, then exits 0. A `ConfigError` at startup is printed, with the variable names and never their values, and exits 1.

**Rules:**

- **The Dockerfile:**
  - **Stage 1** (`node:22.23.4-alpine`) runs `corepack enable` with the pnpm version from the root `package.json`'s `packageManager`. It copies the workspace manifests (`pnpm-lock.yaml`, `pnpm-workspace.yaml`, the root `package.json`, `services/websocket/package.json`) and the service source. Then it runs `pnpm install --frozen-lockfile --filter @aazucena/websocket-bridge...`, builds, and runs `pnpm deploy --filter @aazucena/websocket-bridge --prod /out`.
  - **Stage 2** (`node:22.23.4-alpine`) copies `/out` and `dist`, sets `ENV NODE_ENV=production` and `USER node`, exposes 3001, and runs `CMD ["node", "dist/index.js"]`.
- **The build context is the repo root.** The runbook covers the matching Railway setting.

- [ ] **Step 1: Write the failing tests**

```ts
it('close() disconnects clients and resolves within 10 s'); // a connected client sees 'disconnect' with 'io server disconnect'
it('close() stops new connections'); // connecting after close fails
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm --filter @aazucena/websocket-bridge test`
Expected: FAIL. `close()` doesn't disconnect clients yet.

- [ ] **Step 3: Implement shutdown, then the Dockerfile and compose**

- [ ] **Step 4: Verify the tests and the container**

Run the tests: `pnpm --filter @aazucena/websocket-bridge test`. Then build and check the container:

```bash
docker build -f services/websocket/Dockerfile -t ws-test .
docker run -d --rm --name ws-test -e WS_ENV=development -p 3999:3001 ws-test
curl -s localhost:3999/health
docker exec ws-test whoami
docker stop -t 15 ws-test
docker logs ws-test
docker rmi ws-test
```

Expected:

- The tests pass.
- `/health` returns the JSON.
- `whoami` prints `node`.
- `docker stop` takes well under 15 s, and the logs show a clean shutdown.
- The image builds from the lockfile with no `npm` step.

- [ ] **Step 5: Commit, one per concern**

```bash
git add services/websocket/src/index.ts services/websocket/src/server.ts services/websocket/test/shutdown.test.ts
git commit -m "✨ feat(websocket): close gracefully on sigterm"
git add services/websocket/Dockerfile services/websocket/compose.yml services/websocket/.dockerignore
git commit -m "🐳 build(websocket): a pnpm-locked, multi-stage, non-root image"
```

### Task 6: Analytics issues tokens to logged-in sessions, and stops recording broadcast failures as DOWN rows

**Files:**

- Create: `apps/analytics/src/app/api/realtime/token/route.ts`, `route.test.ts`
- Modify: `apps/analytics/src/lib/session.ts` (add the helper below), `apps/analytics/src/app/api/ingest/route.ts` (the failed-broadcast handler)

**Interfaces:**

- Consumes: `signRealtimeToken` (Task 2), `SESSION_COOKIE`.
- Produces:
  - `isValidSession(value: string | undefined): boolean` in `lib/session.ts`. It is true only when `ADMIN_SECRET` is set and the value matches it. Compare with `timingSafeEqual`.
  - `GET /api/realtime/token`:
    - **200** `{ token, expiresAt }` with `Cache-Control: no-store` for a valid `az_session`;
    - **401** otherwise;
    - **503** when `WS_TOKEN_SECRET` is unset.

**Rules:**

- **The token route** is server-only (`export const dynamic = 'force-dynamic'`) and runs on the Node runtime, since `node:crypto` is needed.
- **The ingest route's failed broadcast** no longer inserts a `system_integrity` row (spec decision 5). It logs `console.warn('[WS-Bridge] Emission failed: …')` and calls `Sentry.captureException(err, { tags: { area: 'ws-broadcast' } })`. What the route sends to `/emit` stays unchanged.
- **The intel-bridge reporter guard** (`services/intel-bridge/tests/test_reporters.py`) lists the ingest route as a reporter. Remove it from `REPORTERS`, because that route no longer reports a service id. Do this in the same commit as the ingest change.
- **`AuthGate`** reads the cookie with `===` today. Switch it to `isValidSession`, so there's one comparison in one place.

- [ ] **Step 1: Write the failing tests**

```ts
// route.test.ts  (mock next/headers cookies(); vi.stubEnv)
it('answers 401 without a session cookie');
it('answers 401 for a wrong session cookie');
it('answers 503 when WS_TOKEN_SECRET is unset');
it('returns a token and its expiry for a valid session, uncached'); // headers no-store; expiresAt ≈ now + 300 000
// session.test.ts (or extend an existing test)
it('isValidSession is false when ADMIN_SECRET is unset, even for an empty cookie');
// ingest: a test that a rejected broadcast fetch does not call the ClickHouse insert (mock fetch to reject; spy on the insert)
```

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm --filter analytics test`
Expected: FAIL.

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run the tests and checks**

Run: `pnpm --filter analytics test && pnpm --filter analytics type-check && pnpm --filter analytics lint && (cd services/intel-bridge && .venv/bin/pytest -q)`
Expected: all pass, with no new lint warnings.

- [ ] **Step 5: Commit, one per concern**

```bash
git add apps/analytics/src/lib/session.ts apps/analytics/src/components/common/AuthGate.tsx apps/analytics/src/app/api/realtime/token/route.ts apps/analytics/src/app/api/realtime/token/route.test.ts
git commit -m "🔒 feat(analytics): issue realtime tokens to logged-in sessions only"
git add apps/analytics/src/app/api/ingest/route.ts services/intel-bridge/tests/test_reporters.py
git commit -m "🔇 fix(analytics): report a failed broadcast to sentry, not as a down health row"
```

### Task 7: The dashboard stays connected, shows its state, and drops the socket on logout

**Files:**

- Create: `apps/analytics/src/lib/realtime-state.ts`, `realtime-state.test.ts`, `apps/analytics/src/components/common/RealtimeStatus.tsx`
- Modify:
  - `apps/analytics/src/providers/SocketProvider.tsx`
  - `apps/analytics/src/providers/RootProvider.tsx`: remove the `SocketProvider` and `SocketListener`.
  - `apps/analytics/src/app/(dashboard)/layout.tsx`: mount them there.
  - `apps/analytics/src/components/common/Header.tsx`: render `<RealtimeStatus />`.
  - `apps/analytics/src/components/common/AdminMenu.tsx` and `SessionExpiryDialog.tsx`: call `disconnect()` on logout.
  - `apps/analytics/src/hooks/useSocketListener.ts`: read the socket from the new context shape.

**Interfaces:**

- Consumes: `GET /api/realtime/token` (Task 6); the socket protocol (Task 3).
- Produces:
  - `type RealtimeState = 'connecting' | 'live' | 'reconnecting' | 'offline'`.
  - `nextState(state: RealtimeState, event: 'connect' | 'disconnect' | 'reconnect_attempt' | 'unauthorized' | 'closed'): RealtimeState` (pure).
  - `useRealtime(): { socket: Socket | null; state: RealtimeState; disconnect(): void }`. It replaces `useSocket`; keep `useSocket` as `() => useRealtime().socket` for existing callers.

**Rules:**

- **Socket options:**
  - `reconnection: true`, `reconnectionAttempts: Infinity`.
  - `reconnectionDelay: 1000`, `reconnectionDelayMax: 30000`, `randomizationFactor: 0.5`.
  - `withCredentials: false`.
  - `auth: (cb) => fetch('/api/realtime/token', { cache: 'no-store' })`, which answers `cb({ token })`, or on 401 moves to `offline` and answers with no token.
- **Server-side disconnects:** on `disconnect` with reason `io server disconnect` (a deploy or an expired token), call `socket.connect()` after the backoff delay, because Socket.IO won't retry that reason on its own.
- **After `connect`:** emit `subscribe` with every room in `REALTIME_ROOMS` (the token allows them all).
- **Token refresh:** schedule a refresh at `expiresAt - 60_000`. It fetches a new token and emits `auth:refresh`. If the refresh fails, the server's expiry disconnect plus the reconnect path recovers.
- **`disconnect()`** closes the socket, clears the timers, and sets `offline`. The logout handlers call it before `DELETE /api/auth`.
- **`RealtimeStatus`:**
  - The four states, labelled `● CONNECTING`, `OK LIVE`, `◆ RECONNECTING` and `▲ OFFLINE`.
  - Avra tokens and `micro-label`, `role="status"` with `aria-live="polite"`.
  - It hides itself when `NEXT_PUBLIC_WS_SERVER` is unset.

- [ ] **Step 1: Write the failing tests**

```ts
// realtime-state.test.ts
it('goes connecting → live on connect');
it('goes live → reconnecting on disconnect, and back to live on connect');
it('goes to offline on unauthorized and on closed');
it('leaves offline only on a new connect');
```

Mount-level behaviour (reconnect after a server disconnect, refresh scheduling) is verified by hand in Step 4, since it needs a running service.

- [ ] **Step 2: Run them and watch them fail**

Run: `pnpm --filter analytics test`
Expected: FAIL (the module doesn't exist).

- [ ] **Step 3: Implement it, and move the provider into the dashboard layout**

- [ ] **Step 4: Run the tests and checks, then check the behaviour by hand**

Run the checks:

- `pnpm --filter analytics test && pnpm --filter analytics type-check && pnpm --filter analytics lint`
- `pnpm --filter @aazucena/design-system test` (the analytics token guard)

Check by hand, recording what you saw in the report:

1. Run the websocket service with `WS_ENV=development` and a test `WS_TOKEN_SECRET`, and the analytics dev server logged in.
2. Expect the header to show `OK LIVE`.
3. Stop the service: it should show `◆ RECONNECTING`. Start it again: back to `OK LIVE`.
4. Log out: it should show `▲ OFFLINE`, and the service's client count should be 0.
5. On `/status` (public), no socket opens.

Expected: the checks pass, 0 new warnings, and every behaviour as listed.

- [ ] **Step 5: Commit**

```bash
git add apps/analytics/src/lib/realtime-state.ts apps/analytics/src/lib/realtime-state.test.ts apps/analytics/src/providers/SocketProvider.tsx apps/analytics/src/providers/RootProvider.tsx "apps/analytics/src/app/(dashboard)/layout.tsx" apps/analytics/src/components/common/RealtimeStatus.tsx apps/analytics/src/components/common/AdminMenu.tsx apps/analytics/src/components/common/SessionExpiryDialog.tsx apps/analytics/src/hooks/useSocketListener.ts apps/analytics/src/components/common/Header.tsx
git commit -m "✨ feat(analytics): a live feed that reconnects, refreshes its token and shows its state"
```

### Task 8: intel-bridge checks the websocket, and the docs and runbook describe the new service

**Files:**

- Modify:
  - `services/intel-bridge/monitors.example.json` and `.env.example` (the one-line `MONITORS`)
  - `services/intel-bridge/tests/test_monitors.py` (the expected ids)
  - `services/websocket/README.md`, `docs/CONTEXT.md`, `docs/next-release-backlog.md`
  - `docs/features/websocket-realtime.md` (status line)
  - `apps/analytics/.env.example`: `WS_TOKEN_SECRET`, `NEXT_PUBLIC_WS_SERVER`, `WS_URL`, `WS_INTERNAL_SECRET`, with a comment each.
- Create: `services/websocket/.env.example`

**Interfaces:**

- Consumes: `/health` (Task 1), the variables (Tasks 1, 5, 6).
- Produces: nothing.

**Rules:**

- **The monitor entry:** `{ "id": "websocket", "check": "http_json", "url": "http://websocket.railway.internal:3001/health" }`. Update the test's expected id set to add `websocket`.
- **The websocket README** is titled "realtime only". It covers rooms and the mapping, the token protocol, `/emit` and `/health`, the variables, tests, and the Docker build from the repo root.
- **`docs/CONTEXT.md`:**
  - Fix the line that says `services/` is outside the pnpm workspace. `services/*` is in `pnpm-workspace.yaml` (spec decision 4).
  - Add one paragraph, "**The websocket service does realtime only.**" Cover token-only connections, rooms, the locked `/emit`, health owned by intel-bridge, and the client indicator.
- **The owner runbook** goes in the websocket README, and its pointer in `docs/next-release-backlog.md`. It joins the batched runbooks after intel-bridge's, in this order:
  1. **Generate two secrets.**
     - `WS_TOKEN_SECRET`: set it on the websocket service (Railway) and on analytics (Vercel).
     - `WS_INTERNAL_SECRET`: set it on the websocket service and on analytics, as the same value the ingest route already sends.
     - Leave `WS_ENV` unset in production.
  2. **Set `WS_CORS_ORIGINS`** on the websocket service to the analytics origin only.
  3. **Point the Railway service at the new build:** root directory `/`, Dockerfile path `services/websocket/Dockerfile`.
  4. **Hold the websocket deploy until intel-bridge is confirmed.** Deploy only after the intel-bridge runbook's 30-minute status check passes. If Railway auto-deploys the websocket from `main`, turn that off until then. The deploy also removes the old watchdog (Task 9), which must not happen before the bridge's checks are live.
  5. **Check after the deploy:**
     - `/health` answers.
     - The dashboard header shows `OK LIVE`.
     - The status page lists `websocket` as UP.

  Run `prettier --check` on the changed Markdown.

- [ ] **Step 1: Update the test first** (expected ids include `websocket`). Run `cd services/intel-bridge && .venv/bin/pytest tests/test_monitors.py -q`. Expected: FAIL.
- [ ] **Step 2: Add the monitor to both examples, then run it again.** Expected: PASS. Run the whole bridge suite.
- [ ] **Step 3: Write the docs and examples, then run `pnpm exec prettier --check` on them.** Expected: clean.
- [ ] **Step 4: Commit, one per concern**

```bash
git add services/intel-bridge/monitors.example.json services/intel-bridge/.env.example services/intel-bridge/tests/test_monitors.py
git commit -m "🩺 feat(intel-bridge): check the websocket service's health"
git add services/websocket/README.md services/websocket/.env.example apps/analytics/.env.example docs/CONTEXT.md docs/next-release-backlog.md docs/features/websocket-realtime.md
git commit -m "📝 docs(websocket): realtime only, the token protocol and the runbook"
```

### Task 9: Remove the old health watchdog from the websocket service

**Files:**

- Delete: `services/websocket/src/heartbeat.ts`, `services/websocket/monitors.json`, `services/websocket/src/types.ts` (if nothing else imports it)
- Modify:
  - `services/websocket/src/index.ts`: drop `import './heartbeat'`.
  - `services/websocket/package.json`: drop `node-cron` and `@types/node-cron`.
  - The root `pnpm-lock.yaml`.
  - `services/websocket/compose.yml`: drop `INTERNAL_INGEST_URL`.
- Create: `services/websocket/test/realtime-only.test.ts`

**Interfaces:**

- Consumes: nothing new.
- Produces: nothing new.

**Rules:**

- Nothing in the service may read `INTERNAL_INGEST_URL`, `INGESTION_SECRET_KEY`, `PULSE_CRON` or `MONITORS_CONFIG`, or import `node-cron`.
- This ships in the same deploy the runbook holds until intel-bridge is confirmed (Task 8, step 4).

- [ ] **Step 1: Write the failing test**

```ts
it('keeps the service realtime-only', () => {
  const src = readAllUnder('src'); // every .ts file under services/websocket/src
  for (const banned of [
    'node-cron',
    'INTERNAL_INGEST_URL',
    'INGESTION_SECRET_KEY',
    'PULSE_CRON',
    'MONITORS_CONFIG',
    './heartbeat',
  ])
    expect(src).not.toContain(banned);
  expect(existsSync('monitors.json')).toBe(false);
  expect(JSON.parse(readFileSync('package.json', 'utf8')).dependencies).not.toHaveProperty(
    'node-cron',
  );
});
```

- [ ] **Step 2: Run it and watch it fail**

Run: `pnpm --filter @aazucena/websocket-bridge test`
Expected: FAIL (`heartbeat.ts` exists).

- [ ] **Step 3: Remove the files, imports and dependencies, then run `pnpm install` at the root**

- [ ] **Step 4: Run the suite and the type-check, and rebuild the image once**

Run: `pnpm --filter @aazucena/websocket-bridge test && pnpm --filter @aazucena/websocket-bridge exec tsc --noEmit`, then build the image as in Task 5, Step 4 (build only, then `docker rmi`).
Expected: all pass, and the image builds.

- [ ] **Step 5: Commit**

```bash
git add services/websocket/src services/websocket/monitors.json services/websocket/package.json services/websocket/compose.yml services/websocket/test/realtime-only.test.ts pnpm-lock.yaml
git commit -m "🔥 refactor(websocket): remove the health watchdog now that intel-bridge owns health"
```

---

## Calls made in this plan (author's, for the owner to check)

- **An HMAC token, not a JWT.** The format is 20 lines on each side with no new dependency. One golden test vector pinned on both sides keeps them from drifting.
- **The server maps event type to room.** The ingest route keeps sending what it sends today, so the spec's non-goal holds. A fourth room, `activity`, covers music, form and easter-egg events, so nothing that broadcasts today goes silent.
- **Refresh, not reconnect, every 5 minutes.** The client renews its token over the open socket a minute before expiry, so the indicator doesn't flicker to "reconnecting" on a schedule. The server's expiry disconnect is the backstop.
- **The `/status` HTML page is removed.** It loaded the Tailwind CDN and duplicated `/health`, and intel-bridge's status page is now the human view.
- **The header shows the indicator,** so it's visible on every dashboard page.
- **`AuthGate` switches to the shared constant-time `isValidSession`.** It used `===` before, and now one helper checks the session for both the gate and the token route.
- **Removing the watchdog is its own last task, gated by the runbook, not the code.** Every runbook runs in one batch, so the deploy order (intel-bridge confirmed, then the websocket deploy) is the gate.
