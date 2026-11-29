import { createHmac } from 'node:crypto';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from '../src/config';
import { createRealtimeServer } from '../src/server';

const SECRET = 'test-token-secret';
const ALL_ROOMS = ['visitors', 'health', 'ai', 'activity'];

const config: Config = {
  env: 'production',
  port: 0,
  internalSecret: 'test-internal-secret',
  tokenSecret: SECRET,
  corsOrigins: ['http://localhost:3000'],
};

/** Signs `v1.<payload>.<signature>` itself, so the tests pin the wire format. */
function mint(opts: { ttlS?: number; rooms?: string[]; secret?: string; sub?: string } = {}) {
  const iat = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      sub: opts.sub ?? 'admin',
      rooms: opts.rooms ?? ALL_ROOMS,
      iat,
      exp: iat + (opts.ttlS ?? 300),
    }),
  ).toString('base64url');
  const signature = createHmac('sha256', opts.secret ?? SECRET)
    .update(`v1.${payload}`)
    .digest('base64url');
  return `v1.${payload}.${signature}`;
}

let server: ReturnType<typeof createRealtimeServer> | undefined;
let clients: Socket[] = [];

async function start(cfg: Config = config) {
  server = createRealtimeServer(cfg);
  const port = await server.listen(0);
  return `http://127.0.0.1:${port}`;
}

function client(url: string, token?: string) {
  const socket = connect(url, {
    auth: token === undefined ? {} : { token },
    reconnection: false,
    transports: ['websocket'],
    forceNew: true,
  });
  clients.push(socket);
  return socket;
}

const opened = (s: Socket) =>
  new Promise<void>((resolve, reject) => {
    s.once('connect', () => resolve());
    s.once('connect_error', reject);
  });

const failed = (s: Socket) =>
  new Promise<Error>((resolve, reject) => {
    s.once('connect_error', resolve);
    s.once('connect', () => reject(new Error('connected, expected a refusal')));
  });

const closed = (s: Socket) => new Promise<string>((resolve) => s.once('disconnect', resolve));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

afterEach(async () => {
  clients.forEach((s) => s.close());
  clients = [];
  await server?.close();
  server = undefined;
});

describe('connection auth', () => {
  it('rejects a connection without a token', async () => {
    const url = await start();
    const err = await failed(client(url));
    expect(err.message).toBe('unauthorized');
  });

  it('rejects an expired or wrongly signed token', async () => {
    const url = await start();
    expect((await failed(client(url, mint({ ttlS: -10 })))).message).toBe('unauthorized');
    expect((await failed(client(url, mint({ secret: 'other-secret' })))).message).toBe(
      'unauthorized',
    );
    expect((await failed(client(url, 'not-a-token'))).message).toBe('unauthorized');
  });

  it('refuses every connection when the server has no token secret', async () => {
    const url = await start({ ...config, env: 'development', tokenSecret: '' });
    // A token signed with the empty key must not pass.
    const err = await failed(client(url, mint({ secret: '' })));
    expect(err.message).toBe('unauthorized');
  });

  it('refuses a correctly signed token that exceeds the size cap', async () => {
    const url = await start();
    // Correctly signed, so only the size cap can refuse it.
    const socket = client(url, mint({ rooms: Array(20_000).fill('visitors') }));
    const outcome = await Promise.race([
      failed(socket).then(() => 'refused'),
      closed(socket).then(() => 'refused'),
      sleep(3000).then(() => 'hung'),
    ]);
    expect(outcome).toBe('refused');
    expect(socket.connected).toBe(false);
  });
});

describe('rooms', () => {
  it('joins allowed rooms and rejects unknown or disallowed ones', async () => {
    const url = await start();
    const socket = client(url, mint({ rooms: ['health'] }));
    await opened(socket);
    const ack = await socket.emitWithAck('subscribe', { rooms: ['health', 'admin', ''] });
    expect(ack).toEqual({ joined: ['health'], rejected: ['admin', ''] });
  });

  it('rejects a malformed subscribe payload without joining anything', async () => {
    const url = await start();
    const socket = client(url, mint());
    await opened(socket);
    const ack = await socket.emitWithAck('subscribe', { rooms: 'visitors' });
    expect(ack).toEqual({ joined: [], rejected: [] });
  });

  it('delivers a room event only to its subscribers', async () => {
    const url = await start();
    const visitors = client(url, mint());
    const health = client(url, mint());
    const silent = client(url, mint());
    await Promise.all([opened(visitors), opened(health), opened(silent)]);
    await visitors.emitWithAck('subscribe', { rooms: ['visitors'] });
    await health.emitWithAck('subscribe', { rooms: ['health'] });

    const got: Record<string, unknown[]> = { visitors: [], health: [], silent: [] };
    visitors.on('telemetry_signal', (m) => got.visitors.push(m));
    health.on('telemetry_signal', (m) => got.health.push(m));
    silent.on('telemetry_signal', (m) => got.silent.push(m));

    server!.io.to('visitors').emit('telemetry_signal', { type: 'telemetry_event' });
    await sleep(300);
    expect(got.visitors).toEqual([{ type: 'telemetry_event' }]);
    expect(got.health).toEqual([]);
    expect(got.silent).toEqual([]);
  });
});

describe('expiry and refresh', () => {
  it('disconnects a socket when its token expires', async () => {
    const url = await start();
    const socket = client(url, mint({ ttlS: 1 }));
    await opened(socket);
    const reason = await Promise.race([closed(socket), sleep(4000).then(() => 'still open')]);
    expect(reason).toBe('io server disconnect');
  });

  it('keeps a socket alive past expiry after a successful refresh', async () => {
    const url = await start();
    const socket = client(url, mint({ ttlS: 1 }));
    await opened(socket);
    const fresh = mint({ ttlS: 60 });
    const ack = await socket.emitWithAck('auth:refresh', { token: fresh });
    expect(ack).toEqual({ ok: true, exp: expect.any(Number) });
    await sleep(2200);
    expect(socket.connected).toBe(true);
  });

  it('applies the refreshed token rooms to later subscribes', async () => {
    const url = await start();
    const socket = client(url, mint({ rooms: ['health'] }));
    await opened(socket);
    await socket.emitWithAck('auth:refresh', { token: mint({ rooms: ['ai'] }) });
    const ack = await socket.emitWithAck('subscribe', { rooms: ['health', 'ai'] });
    expect(ack).toEqual({ joined: ['ai'], rejected: ['health'] });
  });

  it('rejects a refresh with a bad token and keeps the old expiry', async () => {
    const url = await start();
    const socket = client(url, mint({ ttlS: 1 }));
    await opened(socket);
    const ack = await socket.emitWithAck('auth:refresh', {
      token: mint({ secret: 'wrong', ttlS: 60 }),
    });
    expect(ack).toEqual({ ok: false, reason: expect.any(String) });
    const reason = await Promise.race([closed(socket), sleep(4000).then(() => 'still open')]);
    expect(reason).toBe('io server disconnect');
  });
});
