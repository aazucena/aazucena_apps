import { readdirSync, readFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { CHANNEL_BY_TYPE } from '../channels';
import type { Config } from '../config';
import { createRealtimeServer } from '../server';
import { config, mint } from './helpers';

const CAP = 65_536;

let server: ReturnType<typeof createRealtimeServer> | undefined;
let clients: Socket[] = [];

async function start(cfg: Config = config) {
  server = createRealtimeServer(cfg);
  const port = await server.listen(0);
  return { url: `http://127.0.0.1:${port}`, port };
}

async function joined(url: string, rooms: string[], token = mint()) {
  const socket = connect(url, {
    auth: { token },
    reconnection: false,
    transports: ['websocket'],
    forceNew: true,
  });
  clients.push(socket);
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  const ack = await new Promise<{ joined: string[]; rejected: string[] }>((resolve) =>
    socket.emit('subscribe', { rooms }, resolve),
  );
  const received: unknown[] = [];
  socket.on('telemetry_signal', (p) => received.push(p));
  return { socket, ack, received };
}

const post = (url: string, body: string, secret: string | null = config.internalSecret) =>
  fetch(`${url}/emit`, {
    method: 'POST',
    headers: secret === null ? {} : { 'x-internal-secret': secret },
    body,
  });

/** A valid visitors event whose `pad` field brings the JSON to exactly `bytes`. */
function eventOfSize(bytes: number) {
  const base = JSON.stringify({ type: 'telemetry_event', pad: '' });
  return JSON.stringify({ type: 'telemetry_event', pad: 'x'.repeat(bytes - base.length) });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

afterEach(async () => {
  clients.forEach((s) => s.close());
  clients = [];
  await server?.close();
  server = undefined;
});

describe('POST /emit secret', () => {
  it('refuses a missing, wrong or different-length secret', async () => {
    const { url } = await start();
    const body = JSON.stringify({ type: 'telemetry_event' });
    expect((await post(url, body, null)).status).toBe(401);
    expect((await post(url, body, 'wrong-internal-secre')).status).toBe(401); // same length
    expect((await post(url, body, 'short')).status).toBe(401);
    expect((await post(url, body, `${config.internalSecret}-longer`)).status).toBe(401);
    expect((await post(url, body)).status).toBe(200);
  });

  it('is open only in development with an empty secret', async () => {
    const { url } = await start({ ...config, env: 'development', internalSecret: '' });
    expect((await post(url, JSON.stringify({ type: 'telemetry_event' }), null)).status).toBe(200);
  });
});

describe('POST /emit body', () => {
  it('accepts exactly 65,536 bytes and refuses 65,537', async () => {
    const { url } = await start();
    expect((await post(url, eventOfSize(CAP))).status).toBe(200);
    expect((await post(url, eventOfSize(CAP + 1))).status).toBe(413);
  });

  it('caps a chunked body with no content-length', async () => {
    const { port } = await start();
    const status = await new Promise<number | string>((resolve) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port,
          path: '/emit',
          method: 'POST',
          headers: { 'x-internal-secret': config.internalSecret, 'transfer-encoding': 'chunked' },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        },
      );
      // The server may destroy the socket mid-write; the status still arrives first.
      req.on('error', () => resolve('reset'));
      const chunk = 'x'.repeat(16_384);
      for (let i = 0; i < 8; i++) req.write(chunk);
      req.end();
    });
    expect(status).toBe(413);
  });

  it('refuses invalid json, arrays and unknown types', async () => {
    const { url } = await start();
    for (const body of [
      '{not json',
      '',
      '[]',
      '"text"',
      'null',
      JSON.stringify({ type: 'nope' }),
      JSON.stringify({ type: '__proto__' }),
      JSON.stringify({}),
    ]) {
      expect((await post(url, body)).status, body).toBe(400);
    }
  });
});

describe('POST /emit delivery', () => {
  it('sends a visitors event only to the visitors room', async () => {
    const { url } = await start();
    const visitors = await joined(url, ['visitors']);
    const health = await joined(url, ['health']);
    const body = { type: 'telemetry_event', path: '/' };
    expect((await post(url, JSON.stringify(body))).status).toBe(200);
    await sleep(150);
    expect(visitors.received).toEqual([body]);
    expect(health.received).toEqual([]);
  });

  it('maps every ingest type to its room', async () => {
    const { url } = await start();
    const rooms = ['visitors', 'health', 'ai', 'activity'];
    const subs = Object.fromEntries(
      await Promise.all(rooms.map(async (r) => [r, await joined(url, [r])] as const)),
    );
    for (const [type, room] of Object.entries(CHANNEL_BY_TYPE)) {
      for (const s of Object.values(subs)) s.received.length = 0;
      expect((await post(url, JSON.stringify({ type }))).status).toBe(200);
      await sleep(100);
      for (const r of rooms) {
        expect(subs[r]!.received, `${type} -> ${r}`).toEqual(r === room ? [{ type }] : []);
      }
    }
  });

  it('delivers nothing to a client refused a room', async () => {
    const { url } = await start();
    const limited = await joined(url, ['visitors'], mint({ rooms: ['health'] }));
    expect(limited.ack).toEqual({ joined: [], rejected: ['visitors'] });
    expect((await post(url, JSON.stringify({ type: 'telemetry_event' }))).status).toBe(200);
    await sleep(150);
    expect(limited.received).toEqual([]);
  });
});

describe('no global broadcast', () => {
  it('has no io.emit( anywhere under src', () => {
    const dir = join(__dirname, '..');
    const files = readdirSync(dir).filter((file) => file.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      expect(readFileSync(join(dir, file), 'utf8'), file).not.toContain('io.emit(');
    }
  });
});
