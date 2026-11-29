import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Server } from 'socket.io';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openRealtimeConnection, type TokenResult } from './realtime-connection';
import type { RealtimeEvent } from './realtime-state';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const GOOD: TokenResult = { token: 'good', expiresAt: Date.now() + 300_000 };

let http: HttpServer;
let ioServer: Server;
let url: string;
let closers: Array<() => void> = [];

beforeEach(async () => {
  http = createServer();
  ioServer = new Server(http);
  ioServer.use((socket, next) =>
    socket.handshake.auth.token === 'good' ? next() : next(new Error('unauthorized')),
  );
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
});

afterEach(async () => {
  closers.forEach((c) => c());
  closers = [];
  await new Promise<void>((r) => void ioServer.close(() => r()));
});

function open(fetchToken: () => Promise<TokenResult | 'unauthorized' | null>) {
  const events: RealtimeEvent[] = [];
  const conn = openRealtimeConnection({
    url,
    fetchToken,
    onEvent: (e) => events.push(e),
    backoffBaseMs: 20,
    backoffMaxMs: 50,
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
