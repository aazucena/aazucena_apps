import net from 'node:net';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRealtimeServer } from '../src/server';
import { createShutdown } from '../src/shutdown';
import { config, mint } from './helpers';

let clients: Socket[] = [];

afterEach(() => {
  for (const c of clients) c.close();
  clients = [];
});

function client(url: string) {
  const socket = connect(url, {
    auth: { token: mint() },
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

describe('close()', () => {
  it('disconnects clients and resolves within 10 s', async () => {
    const server = createRealtimeServer(config);
    const port = await server.listen(0);
    const socket = client(`http://127.0.0.1:${port}`);
    await opened(socket);
    const reason = new Promise<string>((resolve) => socket.once('disconnect', resolve));

    const started = Date.now();
    await server.close();

    expect(await reason).toBe('io server disconnect');
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it('stops new connections', async () => {
    const server = createRealtimeServer(config);
    const port = await server.listen(0);
    await server.close();

    const late = client(`http://127.0.0.1:${port}`);
    const error = await new Promise<Error>((resolve, reject) => {
      late.once('connect_error', resolve);
      late.once('connect', () => reject(new Error('connected after close')));
    });
    expect(error).toBeInstanceOf(Error);
  });
});

describe('close() deadline and repeat calls', () => {
  it('resolves near the deadline while a keep-alive connection stays open', async () => {
    const server = createRealtimeServer(config, { closeDeadlineMs: 50 });
    const port = await server.listen(0);
    // A raw client that sends half a request and then holds the connection.
    const raw = net.connect(port, '127.0.0.1');
    await new Promise<void>((resolve) => raw.once('connect', () => resolve()));
    raw.write('GET /health HTTP/1.1\r\nHost: x\r\nContent-Length: 10\r\n\r\n');
    await new Promise((r) => setTimeout(r, 20));

    const started = Date.now();
    await server.close();
    const took = Date.now() - started;
    raw.destroy();

    expect(took).toBeGreaterThanOrEqual(40);
    expect(took).toBeLessThan(1_000);
  });

  it('is safe to call twice', async () => {
    const server = createRealtimeServer(config);
    await server.listen(0);
    const first = server.close();
    const second = server.close();
    await expect(Promise.all([first, second])).resolves.toBeDefined();
    await expect(server.close()).resolves.toBeUndefined();
  });
});

describe('createShutdown()', () => {
  it('exits 0 once close resolves', async () => {
    const exit = vi.fn();
    const shutdown = createShutdown({
      close: async () => {},
      exit,
      hardExitMs: 1_000,
      log: () => {},
    });
    shutdown('SIGTERM');
    await new Promise((r) => setTimeout(r, 10));
    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('exits 1 at the hard deadline when close never resolves', async () => {
    const exit = vi.fn();
    const shutdown = createShutdown({
      close: () => new Promise<void>(() => {}),
      exit,
      hardExitMs: 30,
      log: () => {},
    });
    shutdown('SIGTERM');
    expect(exit).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 80));
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('ignores a second signal', async () => {
    const close = vi.fn(async () => {});
    const shutdown = createShutdown({ close, exit: () => {}, hardExitMs: 1_000, log: () => {} });
    shutdown('SIGTERM');
    shutdown('SIGINT');
    expect(close).toHaveBeenCalledTimes(1);
  });
});
