import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openRealtimeConnection, type TokenResult } from '../realtime-connection';
import type { RealtimeEvent } from '../realtime-state';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const GOOD: TokenResult = { token: 'good', ttlMs: 300_000, expiresAt: Date.now() + 300_000 };

let http: HttpServer;
let ioServer: Server;
let url: string;
let closers: Array<() => void> = [];
/** Every engine.io connection the server ever accepted, so a brief one counts too. */
let engineConnections = 0;

beforeEach(async () => {
  http = createServer();
  ioServer = new Server(http);
  engineConnections = 0;
  ioServer.engine.on('connection', () => engineConnections++);
  ioServer.use((socket, next) =>
    socket.handshake.auth.token === 'good' ? next() : next(new Error('unauthorized')),
  );
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});

afterEach(async () => {
  vi.restoreAllMocks();
  closers.forEach((c) => c());
  closers = [];
  await new Promise<void>((r) => void ioServer.close(() => r()));
});

function open(
  fetchToken: () => Promise<TokenResult | 'unauthorized' | null>,
  extra: Partial<Parameters<typeof openRealtimeConnection>[0]> = {},
) {
  const events: RealtimeEvent[] = [];
  const conn = openRealtimeConnection({
    url,
    fetchToken,
    onEvent: (e) => events.push(e),
    backoffBaseMs: 20,
    backoffMaxMs: 50,
    ...extra,
  });
  closers.push(conn.close);
  return { conn, events };
}

describe('openRealtimeConnection', () => {
  it('tries again after the server rejects a handshake', async () => {
    const fetchToken = vi
      .fn<() => Promise<TokenResult | 'unauthorized' | null>>()
      .mockResolvedValueOnce(null)
      .mockResolvedValue(GOOD);
    const { events } = open(fetchToken);
    await wait(600);
    expect(fetchToken.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(events).toContain('connect');
    expect(ioServer.engine.clientsCount).toBe(1);
  });

  it('tries again after the server rejects the token in the handshake', async () => {
    const fetchToken = vi
      .fn<() => Promise<TokenResult | 'unauthorized' | null>>()
      .mockResolvedValueOnce({ ...GOOD, token: 'bad' })
      .mockResolvedValue(GOOD);
    const { events } = open(fetchToken);
    await wait(600);
    expect(fetchToken.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(events).toContain('connect');
    expect(ioServer.of('/').sockets.size).toBe(1);
  });

  it('opens no transport at any point when the token route answers 401', async () => {
    const fetchToken = vi
      .fn<() => Promise<TokenResult | 'unauthorized' | null>>()
      .mockResolvedValue('unauthorized');
    const { events } = open(fetchToken);
    await wait(400);
    expect(fetchToken).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['unauthorized']);
    expect(engineConnections).toBe(0);
  });

  it('reconnects by itself after the server disconnects it', async () => {
    const fetchToken = vi.fn(async () => GOOD as TokenResult | 'unauthorized' | null);
    const { conn, events } = open(fetchToken);
    await wait(300);
    expect(events).toEqual(['connect']);
    const firstId = conn.socket.id;

    ioServer.disconnectSockets(true); // what a restart or deploy does
    await wait(500);
    expect(events.filter((e) => e === 'connect')).toHaveLength(2);
    expect(events).toContain('disconnect');
    expect(conn.socket.connected).toBe(true);
    expect(conn.socket.id).not.toBe(firstId);
    expect(fetchToken).toHaveBeenCalledTimes(2); // a fresh token for the new attempt
    expect(ioServer.of('/').sockets.size).toBe(1);
  });

  it('reconnects with a fresh token after the transport drops', async () => {
    const fetchToken = vi.fn(async () => GOOD as TokenResult | 'unauthorized' | null);
    const { conn, events } = open(fetchToken);
    await wait(300);
    for (const socket of ioServer.of('/').sockets.values()) socket.conn.close();
    await wait(500);
    expect(events.filter((e) => e === 'connect')).toHaveLength(2);
    expect(conn.socket.connected).toBe(true);
    expect(fetchToken).toHaveBeenCalledTimes(2);
  });

  it('ends offline on a 401 and makes no further attempts', async () => {
    const fetchToken = vi
      .fn<() => Promise<TokenResult | 'unauthorized' | null>>()
      .mockResolvedValue('unauthorized');
    const { events } = open(fetchToken);
    await wait(400);
    expect(fetchToken).toHaveBeenCalledTimes(1);
    expect(events).toEqual(['unauthorized']);
    expect(ioServer.engine.clientsCount).toBe(0);
  });

  it('opens no transport when closed right after creation', async () => {
    const fetchToken = vi.fn(async () => GOOD as TokenResult | 'unauthorized' | null);
    const { conn } = open(fetchToken);
    conn.close();
    await wait(300);
    expect(fetchToken).not.toHaveBeenCalled();
    expect(ioServer.engine.clientsCount).toBe(0);
  });
});

describe('token refresh', () => {
  const realNow = Date.now.bind(Date);

  it.each([
    ['10 minutes ahead', 600_000],
    ['10 minutes behind', -600_000],
  ])(
    'schedules the refresh 240 s after receipt with the browser clock %s',
    async (_label, skew) => {
      vi.spyOn(Date, 'now').mockImplementation(() => realNow() + skew);
      const timers = vi.spyOn(globalThis, 'setTimeout');
      // expiresAt comes from the server's clock, as the token route sends it.
      const fetchToken = vi.fn(async () => ({
        token: 'good',
        ttlMs: 300_000,
        expiresAt: realNow() + 300_000,
      }));
      const { events } = open(fetchToken);
      await wait(300);
      expect(events).toEqual(['connect']);
      expect(timers).toHaveBeenCalledWith(expect.any(Function), 240_000);
      expect(fetchToken).toHaveBeenCalledTimes(1); // no refresh storm
    },
  );

  it('never schedules a refresh sooner than the minimum delay', async () => {
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const fetchToken = vi.fn(async () => ({ token: 'good', ttlMs: 10_000 }));
    open(fetchToken);
    await wait(300);
    // ttl 10 s minus the 60 s lead would be negative; the 30 s floor holds.
    expect(timers).toHaveBeenCalledWith(expect.any(Function), 30_000);
    expect(fetchToken).toHaveBeenCalledTimes(1);
  });

  it('refreshes over the open socket and stays connected past the token lifetime', async () => {
    const TTL_MS = 1500;
    let refreshes = 0;
    // A server that drops each socket when its token lapses, like the real one.
    ioServer.on('connection', (socket) => {
      let expiry = setTimeout(() => socket.disconnect(true), TTL_MS);
      socket.on('auth:refresh', (payload: { token?: string }) => {
        if (payload?.token !== 'good') return;
        refreshes++;
        clearTimeout(expiry);
        expiry = setTimeout(() => socket.disconnect(true), TTL_MS);
      });
      socket.on('disconnect', () => clearTimeout(expiry));
    });
    const fetchToken = vi.fn(async () => ({ token: 'good', ttlMs: TTL_MS }));
    const { conn, events } = open(fetchToken, { refreshLeadMs: 1000, minRefreshDelayMs: 100 });
    await wait(200);
    const id = conn.socket.id;

    await wait(2600); // well past one lifetime: only refreshes keep it up
    expect(events).toEqual(['connect']);
    expect(conn.socket.connected).toBe(true);
    expect(conn.socket.id).toBe(id);
    expect(refreshes).toBeGreaterThanOrEqual(4);
    expect(refreshes).toBeLessThanOrEqual(6);
  });
});
