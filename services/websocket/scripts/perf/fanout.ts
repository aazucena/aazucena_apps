/**
 * Fan-out timing probe: N clients in room `activity`, 20 `/emit` events.
 *
 *   pnpm --filter @aazucena/websocket-bridge exec tsx scripts/perf/fanout.ts --clients 200
 *
 * Starts the server in this process on an ephemeral port with throwaway
 * secrets, so nothing here touches a real deployment. Prints the median and
 * p95 time from sending an event to the last client receiving it (per client
 * receive time, all clients pooled) and the RSS growth per connected client.
 */
import { createHmac } from 'node:crypto';
import http from 'node:http';
import { io as connect, type Socket } from 'socket.io-client';
import type { Config } from '../../src/config';
import { createRealtimeServer } from '../../src/server';

const EVENTS = 20;
const TOKEN_SECRET = 'perf-token-secret';
const INTERNAL_SECRET = 'perf-internal-secret';

function arg(name: string, fallback: number): number {
  const at = process.argv.indexOf(`--${name}`);
  const value = at >= 0 ? Number(process.argv[at + 1]) : fallback;
  if (!Number.isInteger(value) || value < 1)
    throw new Error(`--${name} must be a positive integer`);
  return value;
}

function mint(): string {
  const iat = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({ sub: 'admin', rooms: ['activity'], iat, exp: iat + 300 }),
  ).toString('base64url');
  const sig = createHmac('sha256', TOKEN_SECRET).update(`v1.${payload}`).digest('base64url');
  return `v1.${payload}.${sig}`;
}

function emit(port: number, body: object): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        port,
        host: '127.0.0.1',
        path: '/emit',
        method: 'POST',
        headers: { 'x-internal-secret': INTERNAL_SECRET, 'content-type': 'application/json' },
      },
      (res) => {
        res.resume();
        res.on('end', () =>
          res.statusCode === 200 ? resolve() : reject(new Error(`emit ${res.statusCode}`)),
        );
      },
    );
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });
}

function percentile(sorted: number[], pct: number): number {
  const rank = (sorted.length - 1) * pct;
  const low = Math.floor(rank);
  const high = Math.min(low + 1, sorted.length - 1);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

async function main() {
  const clients = arg('clients', 50);
  const config: Config = {
    env: 'production',
    port: 0,
    internalSecret: INTERNAL_SECRET,
    tokenSecret: TOKEN_SECRET,
    corsOrigins: ['http://localhost:3000'],
  };
  const server = createRealtimeServer(config);
  const port = await server.listen(0);

  global.gc?.();
  const rssBefore = process.memoryUsage().rss;

  const sockets: Socket[] = [];
  const arrivals = new Map<number, number[]>();
  await Promise.all(
    Array.from(
      { length: clients },
      () =>
        new Promise<void>((resolve, reject) => {
          const socket = connect(`http://127.0.0.1:${port}`, {
            auth: { token: mint() },
            transports: ['websocket'],
            forceNew: true,
          });
          socket.on('connect_error', reject);
          socket.on('telemetry_signal', (body: { seq: number }) => {
            const list = arrivals.get(body.seq) ?? [];
            list.push(performance.now());
            arrivals.set(body.seq, list);
          });
          socket.on('connect', () =>
            socket.emit('subscribe', { rooms: ['activity'] }, () => resolve()),
          );
          sockets.push(socket);
        }),
    ),
  );

  global.gc?.();
  const rssAfter = process.memoryUsage().rss;
  const kbPerClient = (rssAfter - rssBefore) / 1024 / clients;

  const sentAt = new Map<number, number>();
  for (let seq = 0; seq < EVENTS; seq++) {
    sentAt.set(seq, performance.now());
    await emit(port, { type: 'music_playback', seq });
    // Wait for every client to see this event before the next.
    const deadline = performance.now() + 5000;
    while ((arrivals.get(seq)?.length ?? 0) < clients && performance.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1));
    }
  }

  const times: number[] = [];
  let missing = 0;
  for (const [seq, start] of sentAt) {
    const list = arrivals.get(seq) ?? [];
    missing += clients - list.length;
    for (const t of list) times.push(t - start);
  }
  times.sort((a, b) => a - b);
  const result = {
    clients,
    events: EVENTS,
    deliveries: times.length,
    missing,
    median_ms: Number(percentile(times, 0.5).toFixed(2)),
    p95_ms: Number(percentile(times, 0.95).toFixed(2)),
    rss_kb_per_client: Number(kbPerClient.toFixed(1)),
  };
  console.log(JSON.stringify(result));

  for (const s of sockets) s.disconnect();
  await server.close();
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
