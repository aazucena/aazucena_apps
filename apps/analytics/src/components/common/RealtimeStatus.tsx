'use client';

import { Badge } from '@aazucena/ui/components/ui/badge';
import { useRealtime } from '@/providers/SocketProvider';
import type { RealtimeState } from '@/lib/realtime-state';

const PRESENTATION: Record<
  RealtimeState,
  { label: string; variant: 'secondary' | 'success' | 'warning' | 'destructive' }
> = {
  connecting: { label: '● CONNECTING', variant: 'secondary' },
  live: { label: 'OK LIVE', variant: 'success' },
  reconnecting: { label: '◆ RECONNECTING', variant: 'warning' },
  offline: { label: '▲ OFFLINE', variant: 'destructive' },
};

/** Header badge for the live feed. Hidden when no websocket service is configured. */
export function RealtimeStatus() {
  const { state } = useRealtime();
  if (!process.env.NEXT_PUBLIC_WS_SERVER) return null;
  const { label, variant } = PRESENTATION[state];

  return (
    <Badge
      role="status"
      aria-live="polite"
      variant={variant}
      size="xs"
      className="micro-label whitespace-nowrap"
    >
      {label}
    </Badge>
  );
}
