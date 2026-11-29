import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createRealtimeServer } from '../src/server';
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
