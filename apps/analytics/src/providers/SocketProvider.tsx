'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import { fetchRealtimeToken, openRealtimeConnection } from '@/lib/realtime-connection';
import { LAST_LOGIN_KEY, SESSION_STARTED_EVENT } from '@/lib/realtime-events';
import { nextState, type RealtimeEvent, type RealtimeState } from '@/lib/realtime-state';

interface RealtimeValue {
  socket: Socket | null;
  state: RealtimeState;
  /** Closes the socket for good (logout). Only a remount reconnects. */
  disconnect(): void;
}

const noop = () => undefined;
const RealtimeContext = createContext<RealtimeValue>({
  socket: null,
  state: 'offline',
  disconnect: noop,
});

export const SocketProvider = ({ children }: { children: React.ReactNode }) => {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [state, setState] = useState<RealtimeState>('connecting');
  const closeRef = useRef<() => void>(noop);
  const stateRef = useRef<RealtimeState>(state);
  // Bumping it re-runs the connect effect, which builds a fresh socket.
  const [generation, setGeneration] = useState(0);

  // Updates the ref synchronously so a session-started event right after a
  // close sees `offline` instead of the last rendered state.
  const send = useCallback((event: RealtimeEvent) => {
    stateRef.current = nextState(stateRef.current, event);
    setState(stateRef.current);
  }, []);

  useEffect(() => {
    const onSessionStarted = () => {
      // Only an offline feed restarts; a live or connecting one keeps its socket.
      if (stateRef.current !== 'offline') return;
      setSocket(null);
      send('session_started');
      setGeneration((g) => g + 1);
    };
    // Another tab logging in writes the same key LoginOverlay stores.
    const onStorage = (e: StorageEvent) => {
      if (e.key === LAST_LOGIN_KEY) onSessionStarted();
    };
    window.addEventListener(SESSION_STARTED_EVENT, onSessionStarted);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SESSION_STARTED_EVENT, onSessionStarted);
      window.removeEventListener('storage', onStorage);
    };
  }, [send]);

  useEffect(() => {
    const WS_SERVER = process.env.NEXT_PUBLIC_WS_SERVER;
    if (!WS_SERVER) return; // Skip connection if WS server is not configured

    const conn = openRealtimeConnection({
      url: WS_SERVER,
      fetchToken: fetchRealtimeToken,
      onEvent: send,
      onConnected: setSocket,
    });
    closeRef.current = () => {
      conn.close();
      send('closed');
    };

    return () => {
      conn.close();
      closeRef.current = noop;
    };
  }, [generation, send]);

  const disconnect = useCallback(() => closeRef.current(), []);

  return (
    <RealtimeContext.Provider value={{ socket, state, disconnect }}>
      {children}
    </RealtimeContext.Provider>
  );
};

export const useRealtime = () => useContext(RealtimeContext);

export const useSocket = () => useRealtime().socket;
