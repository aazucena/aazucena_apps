import { io, type ManagerOptions, type Socket, type SocketOptions } from 'socket.io-client';
import { REALTIME_ROOMS } from './realtime-rooms';
import type { RealtimeEvent } from './realtime-state';

export interface TokenResult {
  token: string;
  expiresAt: number;
}

export type TokenFetcher = () => Promise<TokenResult | 'unauthorized' | null>;

export interface RealtimeConnectionOptions {
  url: string;
  fetchToken: TokenFetcher;
  onEvent(event: RealtimeEvent): void;
  /** Called on every successful connect with the (reused) socket. */
  onConnected?(socket: Socket): void;
  backoffBaseMs?: number;
  backoffMaxMs?: number;
}

export interface RealtimeConnection {
  socket: Socket;
  /** Stops everything: timers, retries and the socket. Safe to call twice. */
  close(): void;
}

const BACKOFF_BASE_MS = 1000;
const BACKOFF_MAX_MS = 30000;
const RANDOMIZATION = 0.5;
const REFRESH_LEAD_MS = 60_000;

/** Returns the token, `'unauthorized'` on 401, or `null` on any other failure. */
export async function fetchRealtimeToken(): Promise<TokenResult | 'unauthorized' | null> {
  try {
    const res = await fetch('/api/realtime/token', { cache: 'no-store' });
    if (res.status === 401) return 'unauthorized';
    if (!res.ok) return null;
    const body = (await res.json()) as Partial<TokenResult>;
    if (typeof body.token !== 'string' || typeof body.expiresAt !== 'number') return null;
    return { token: body.token, expiresAt: body.expiresAt };
  } catch {
    return null;
  }
}

/**
 * Opens the live-feed socket and keeps it connected. Socket.IO retries a lost
 * transport on its own, but it gives up (the socket goes inactive) after a
 * server-side disconnect or a rejected handshake, so those two paths reconnect
 * here with the same backoff. Nothing opens until a deferred `connect()`, so a
 * synchronous teardown (StrictMode, a fast unmount) never touches the network.
 */
export function openRealtimeConnection(opts: RealtimeConnectionOptions): RealtimeConnection {
  const baseMs = opts.backoffBaseMs ?? BACKOFF_BASE_MS;
  const maxMs = opts.backoffMaxMs ?? BACKOFF_MAX_MS;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let manualAttempts = 0;
  let closed = false;

  const backoff = (attempt: number) => {
    const base = Math.min(baseMs * 2 ** attempt, maxMs);
    const jitter = (Math.random() * 2 - 1) * RANDOMIZATION * base;
    return Math.min(Math.max(base + jitter, 0), maxMs);
  };

  const scheduleRetry = () => {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => socket.connect(), backoff(manualAttempts++));
  };

  const socketOptions: Partial<ManagerOptions & SocketOptions> = {
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: baseMs,
    reconnectionDelayMax: maxMs,
    randomizationFactor: RANDOMIZATION,
    withCredentials: false,
    auth: (cb) => {
      void opts.fetchToken().then((result) => {
        if (closed) return;
        if (result === 'unauthorized') {
          // No session: skip the doomed handshake and stay down.
          closed = true;
          clearTimeout(refreshTimer);
          opts.onEvent('unauthorized');
          socket.disconnect();
          return;
        }
        if (result === null) {
          cb({}); // the server rejects it; connect_error below schedules the retry
          return;
        }
        scheduleRefresh(result.expiresAt);
        cb({ token: result.token });
      });
    },
  };
  const socket = io(opts.url, socketOptions);

  function scheduleRefresh(expiresAt: number) {
    clearTimeout(refreshTimer);
    const delay = Math.max(expiresAt - REFRESH_LEAD_MS - Date.now(), 0);
    refreshTimer = setTimeout(() => {
      void opts.fetchToken().then((result) => {
        if (closed || !socket.connected || result === null || result === 'unauthorized') return;
        // A failed refresh needs no handling: the server drops the socket at
        // expiry and the reconnect path fetches a fresh token.
        socket.emit('auth:refresh', { token: result.token });
        scheduleRefresh(result.expiresAt);
      });
    }, delay);
  }

  socket.on('connect', () => {
    manualAttempts = 0;
    opts.onConnected?.(socket);
    opts.onEvent('connect');
    socket.emit('subscribe', { rooms: [...REALTIME_ROOMS] });
  });
  socket.on('disconnect', (reason) => {
    clearTimeout(refreshTimer);
    if (closed || reason === 'io client disconnect') return;
    opts.onEvent('disconnect');
    if (reason === 'io server disconnect') scheduleRetry();
  });
  socket.on('connect_error', (err) => {
    console.warn('[Socket] Connection failed:', err.message);
    // A rejected handshake destroys the socket and the Manager never retries it.
    if (!socket.active && !closed) {
      opts.onEvent('disconnect');
      scheduleRetry();
    }
  });
  socket.io.on('reconnect_attempt', () => opts.onEvent('reconnect_attempt'));

  const startTimer = setTimeout(() => socket.connect(), 0);

  return {
    socket,
    close() {
      closed = true;
      clearTimeout(startTimer);
      clearTimeout(refreshTimer);
      clearTimeout(retryTimer);
      socket.disconnect();
    },
  };
}
