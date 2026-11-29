import * as Sentry from '@sentry/nextjs';

/**
 * Handles a rejected `/emit` fetch from the ingest route. A failed broadcast
 * means the browser missed a live update, not that the websocket service is
 * down (intel-bridge probes that), so it goes to Sentry and writes no health row.
 */
export function reportBroadcastFailure(err: unknown): void {
  const message = err instanceof Error ? err.message : String(err);
  console.warn(`[WS-Bridge] Emission failed: ${message}`);
  Sentry.captureException(err, { tags: { area: 'ws-broadcast' } });
}
