'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { REALTIME_ROOMS } from '@/lib/realtime-rooms';
import { SESSION_STARTED_EVENT } from '@/lib/realtime-events';
import { nextState, type RealtimeEvent, type RealtimeState } from '@/lib/realtime-state';

interface RealtimeValue {
  socket: Socket | null;
  state: RealtimeState;
  /** Closes the socket for good (logout). Only a remount reconnects. */
  disconnect(): void;
}

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 30000;
const RANDOMIZATION = 0.5;
const REFRESH_LEAD_MS = 60_000;

const noop = () => undefined;
const RealtimeContext = createContext<RealtimeValue>({
  socket: null,
  state: 'offline',
  disconnect: noop,
});

interface TokenResult {
  token: string;
  expiresAt: number;
}

/** Returns the token, `'unauthorized'` on 401, or `null` on any other failure. */
async function fetchToken(): Promise<TokenResult | 'unauthorized' | null> {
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

/** Backoff for server-side disconnects, which Socket.IO does not retry itself. */
function backoffDelay(attempt: number): number {
  const base = Math.min(RECONNECT_BASE_MS * 2 ** attempt, RECONNECT_MAX_MS);
  const jitter = (Math.random() * 2 - 1) * RANDOMIZATION * base;
  return Math.min(Math.max(base + jitter, 0), RECONNECT_MAX_MS);
}

export const SocketProvider = ({ children }: { children: React.ReactNode }) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [state, setState] = useState<RealtimeState>('connecting');
  const closeRef = useRef<() => void>(noop);
  const stateRef = useRef<RealtimeState>(state);
  // Bumping it re-runs the connect effect, which builds a fresh socket.
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const onSessionStarted = () => {
      // Only an offline feed restarts; a live or connecting one keeps its socket.
      if (stateRef.current !== 'offline') return;
      setSocket(null);
      setState((s) => nextState(s, 'session_started'));
      setGeneration((g) => g + 1);
    };
    window.addEventListener(SESSION_STARTED_EVENT, onSessionStarted);
    return () => window.removeEventListener(SESSION_STARTED_EVENT, onSessionStarted);
  }, []);

  useEffect(() => {
    const WS_SERVER = process.env.NEXT_PUBLIC_WS_SERVER;
    if (!WS_SERVER) return; // Skip connection if WS server is not configured

    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let serverDisconnects = 0;
    let closed = false;

    const send = (event: RealtimeEvent) => setState((s) => nextState(s, event));

    const s = io(WS_SERVER, {
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: RECONNECT_BASE_MS,
      reconnectionDelayMax: RECONNECT_MAX_MS,
      randomizationFactor: RANDOMIZATION,
      withCredentials: false,
      auth: (cb) => {
        void fetchToken().then((result) => {
          if (closed) return;
          if (result === 'unauthorized') {
            cb({});
            send('unauthorized');
            s.disconnect();
            return;
          }
          if (result === null) {
            cb({}); // the server rejects it and the reconnect path tries again
            return;
          }
          scheduleRefresh(result.expiresAt);
          cb({ token: result.token });
        });
      },
    });

    function scheduleRefresh(expiresAt: number) {
      clearTimeout(refreshTimer);
      const delay = Math.max(expiresAt - REFRESH_LEAD_MS - Date.now(), 0);
      refreshTimer = setTimeout(() => {
        void fetchToken().then((result) => {
          if (closed || !s.connected || result === null || result === 'unauthorized') return;
          // A failed refresh needs no handling: the server drops the socket at
          // expiry and the reconnect path fetches a fresh token.
          s.emit('auth:refresh', { token: result.token });
          scheduleRefresh(result.expiresAt);
        });
      }, delay);
    }

    s.on('connect', () => {
      serverDisconnects = 0;
      setSocket(s);
      send('connect');
      s.emit('subscribe', { rooms: [...REALTIME_ROOMS] });
    });
    s.on('disconnect', (reason) => {
      clearTimeout(refreshTimer);
      if (closed || reason === 'io client disconnect') return;
      send('disconnect');
      if (reason === 'io server disconnect') {
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => s.connect(), backoffDelay(serverDisconnects++));
      }
    });
    s.on('connect_error', (err) => console.warn('[Socket] Connection failed:', err.message));
    s.io.on('reconnect_attempt', () => send('reconnect_attempt'));

    closeRef.current = () => {
      closed = true;
      clearTimeout(refreshTimer);
      clearTimeout(retryTimer);
      s.disconnect();
      send('closed');
    };

    return () => {
      closed = true;
      clearTimeout(refreshTimer);
      clearTimeout(retryTimer);
      s.disconnect();
      closeRef.current = noop;
    };
  }, [generation]);

  const disconnect = useCallback(() => closeRef.current(), []);

  return (
    <RealtimeContext.Provider value={{ socket, state, disconnect }}>
      {children}
    </RealtimeContext.Provider>
  );
};

export const useRealtime = () => useContext(RealtimeContext);

export const useSocket = () => useRealtime().socket;
