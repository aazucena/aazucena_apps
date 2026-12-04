import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from '../src/config';
import { createRealtimeServer } from '../src/server';
import { config, mint } from './helpers';

const devConfig: Config = {
  env: 'development',
  port: 0,
  internalSecret: '',
  tokenSecret: '',
  corsOrigins: ['http://localhost:3000'],
};

let current: ReturnType<typeof createRealtimeServer> | undefined;
let sockets: Socket[] = [];

async function start(cfg: Config = devConfig) {
  current = createRealtimeServer(cfg);
  const port = await current.listen(0);
  return `http://127.0.0.1:${port}`;
}

afterEach(async () => {
  sockets.forEach((s) => s.close());
  sockets = [];
  await current?.close();
  current = undefined;
});

describe('GET /health', () => {
  it('answers with status, service, uptime and client count', async () => {
    const base = await start();
    const res = await fetch(`${base}/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/application\/json/);
    const body = await res.json();
    expect(body).toEqual({
      status: 'UP',
      service: 'websocket',
      uptime_s: expect.any(Number),
      clients: 0,
    });
    expect(Number.isInteger(body.uptime_s)).toBe(true);
  });

  it('counts authenticated sockets only, not open transports', async () => {
    const base = await start(config);
    // An engine.io session with no namespace handshake: a transport, not a client.
    const handshake = await fetch(`${base}/socket.io/?EIO=4&transport=polling`);
    expect(handshake.status).toBe(200);
    const authed = connect(base, {
      auth: { token: mint() },
      reconnection: false,
      transports: ['websocket'],
      forceNew: true,
    });
    sockets.push(authed);
    await new Promise<void>((resolve, reject) => {
      authed.once('connect', () => resolve());
      authed.once('connect_error', reject);
    });
    expect(current!.io.engine.clientsCount).toBe(2);
    const body = await (await fetch(`${base}/health`)).json();
    expect(body.clients).toBe(1);
  });

  it('answers 404 for / and /status', async () => {
    const base = await start();
    expect((await fetch(`${base}/`, { redirect: 'manual' })).status).toBe(404);
    expect((await fetch(`${base}/status`)).status).toBe(404);
  });
});
