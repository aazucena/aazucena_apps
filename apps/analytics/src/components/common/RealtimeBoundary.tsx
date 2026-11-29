'use client';

import { SocketProvider } from '@/providers/SocketProvider';
import { useSocketListener } from '@/hooks/useSocketListener';

function SocketListener() {
  useSocketListener();
  return null;
}

/** Client wrapper for the server-rendered dashboard layout: opens the live feed. */
export function RealtimeBoundary({ children }: { children: React.ReactNode }) {
  return (
    <SocketProvider>
      <SocketListener />
      {children}
    </SocketProvider>
  );
}
