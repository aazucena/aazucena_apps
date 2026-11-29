import { afterEach, describe, expect, it } from 'vitest';
import type { Config } from '../src/config';
import { createRealtimeServer } from '../src/server';

const devConfig: Config = {
  env: 'development',
  port: 0,
  internalSecret: '',
  tokenSecret: '',
  corsOrigins: ['http://localhost:3000'],
};

let current: ReturnType<typeof createRealtimeServer> | undefined;

async function start() {
  current = createRealtimeServer(devConfig);
  const port = await current.listen(0);
  return `http://127.0.0.1:${port}`;
}

afterEach(async () => {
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

  it('answers 404 for / and /status', async () => {
    const base = await start();
    expect((await fetch(`${base}/`, { redirect: 'manual' })).status).toBe(404);
    expect((await fetch(`${base}/status`)).status).toBe(404);
  });
});
