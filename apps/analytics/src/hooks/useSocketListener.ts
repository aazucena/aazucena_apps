'use client';

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSocket } from '@/providers/SocketProvider';
import type { LogEntry } from '@/components/logs/TelemetryFeed';
import { recordSignal } from '@/lib/realtime-signal';

/**
 * Hook to listen for real-time telemetry signals via WebSocket
 * and manually update the TanStack Query cache.
 */
export function useSocketListener() {
  const socket = useSocket();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!socket) return;

    const handleSignal = (newLog: LogEntry) => {
      console.warn('[Socket] Received signal:', newLog);

      recordSignal(queryClient, newLog);
    };

    socket.on('telemetry_signal', handleSignal);

    return () => {
      socket.off('telemetry_signal', handleSignal);
    };
  }, [socket, queryClient]);
}
