import { io, type ManagerOptions, type Socket, type SocketOptions } from 'socket.io-client';
import { REALTIME_ROOMS } from './realtime-rooms';
import type { RealtimeEvent } from './realtime-state';

export interface TokenResult {
  token: string;
  /** Lifetime in ms. The refresh is timed from receipt, not from `expiresAt`. */
  ttlMs: number;
  /** Expiry on the server's clock (epoch ms). Informational only. */
  expiresAt?: number;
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
  /** How long before expiry to refresh. Default 60 s. */
  refreshLeadMs?: number;
  /** Floor for the refresh delay, so a short or odd lifetime never loops. Default 30 s. */
  minRefreshDelayMs?: number;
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
const MIN_REFRESH_DELAY_MS = 30_000;

/** Returns the token, `'unauthorized'` on 401, or `null` on any other failure. */
export async function fetchRealtimeToken(): Promise<TokenResult | 'unauthorized' | null> {
  try {
    const res = await fetch('/api/realtime/token', { cache: 'no-store' });
    if (res.status === 401) return 'unauthorized';
    if (!res.ok) return null;
    const body = (await res.json()) as Partial<TokenResult>;
    if (typeof body.token !== 'string' || typeof body.ttlMs !== 'number') return null;
    return { token: body.token, ttlMs: body.ttlMs, expiresAt: body.expiresAt };
  } catch {
    return null;
  }
}

/**
 * Opens the live-feed socket and keeps it connected. Every attempt (the first,
 * and each reconnect after a server-side disconnect, a dropped transport or a
 * rejected handshake) fetches a token before it opens a transport, so a page
 * without a session never opens one. Socket.IO's own reconnection is off for
 * that reason; the backoff here replaces it. Nothing opens until a deferred
 * attempt, so a synchronous teardown (StrictMode, a fast unmount) never touches
 * the network.
 */
export function openRealtimeConnection(opts: RealtimeConnectionOptions): RealtimeConnection {
  const baseMs = opts.backoffBaseMs ?? BACKOFF_BASE_MS;
  const maxMs = opts.backoffMaxMs ?? BACKOFF_MAX_MS;
  const leadMs = opts.refreshLeadMs ?? REFRESH_LEAD_MS;
  const minDelayMs = opts.minRefreshDelayMs ?? MIN_REFRESH_DELAY_MS;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let failedAttempts = 0;
  let closed = false;
  let token = '';

  const backoff = (attempt: number) => {
    const base = Math.min(baseMs * 2 ** attempt, maxMs);
    const jitter = (Math.random() * 2 - 1) * RANDOMIZATION * base;
    return Math.min(Math.max(base + jitter, 0), maxMs);
  };

  const scheduleRetry = () => {
    if (closed) return;
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      opts.onEvent('reconnect_attempt');
      void attempt();
    }, backoff(failedAttempts++));
  };

  async function attempt() {
    const result = await opts.fetchToken();
    if (closed) return;
    if (result === 'unauthorized') {
      // No session: stay down without opening a transport.
      closed = true;
      clearTimeout(refreshTimer);
      clearTimeout(retryTimer);
      opts.onEvent('unauthorized');
      return;
    }
    if (result === null) {
      opts.onEvent('disconnect');
      scheduleRetry();
      return;
    }
    token = result.token;
    scheduleRefresh(result.ttlMs);
    socket.connect();
  }

  const socketOptions: Partial<ManagerOptions & SocketOptions> = {
    autoConnect: false,
    reconnection: false,
    withCredentials: false,
    auth: (cb) => cb({ token }),
  };
  const socket = io(opts.url, socketOptions);

  /**
   * Times the next refresh from the moment a token arrives, using only its
   * lifetime. `expiresAt` is on Vercel's clock and `Date.now()` on the
   * browser's, so subtracting them loops or refreshes too late when they differ.
   */
  function scheduleRefresh(ttlMs: number) {
    clearTimeout(refreshTimer);
    const delay = Math.max(minDelayMs, ttlMs - leadMs);
    refreshTimer = setTimeout(() => {
      void opts.fetchToken().then((result) => {
        if (closed || !socket.connected || result === null || result === 'unauthorized') return;
        // A failed refresh needs no handling: the server drops the socket at
        // expiry and the reconnect path fetches a fresh token.
        socket.emit('auth:refresh', { token: result.token });
        scheduleRefresh(result.ttlMs);
      });
    }, delay);
  }

  socket.on('connect', () => {
    failedAttempts = 0;
    opts.onConnected?.(socket);
    opts.onEvent('connect');
    socket.emit('subscribe', { rooms: [...REALTIME_ROOMS] });
  });
  socket.on('disconnect', (reason) => {
    clearTimeout(refreshTimer);
    if (closed || reason === 'io client disconnect') return;
    opts.onEvent('disconnect');
    scheduleRetry();
  });
  socket.on('connect_error', (err) => {
    console.warn('[Socket] Connection failed:', err.message);
    if (closed) return;
    opts.onEvent('disconnect');
    scheduleRetry();
  });

  const startTimer = setTimeout(() => void attempt(), 0);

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
