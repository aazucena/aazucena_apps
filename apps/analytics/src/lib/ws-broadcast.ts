import * as Sentry from '@sentry/nextjs';

/**
 * Handles a rejected `/emit` fetch from the ingest route. A failed broadcast
 * means the browser missed a live update, not that the websocket service is
 * down (intel-bridge probes that), so it goes to Sentry and writes no health row.
 */
export function reportBroadcastFailure(err: unknown, extra?: Record<string, unknown>): void {
  const message = err instanceof Error ? err.message : String(err);
  console.warn(`[WS-Bridge] Emission failed: ${message}`);
  Sentry.captureException(err, {
    tags: { area: 'ws-broadcast' },
    ...(extra ? { extra } : {}),
  });
}

/**
 * Handles the `/emit` response. A 401 (mismatched `WS_INTERNAL_SECRET`), 400 or
 * 413 means every broadcast is dropped while the badge still reads LIVE, so any
 * non-2xx is reported like a failed fetch. Only the status goes out, never the
 * request headers.
 */
export function reportBroadcastResponse(res: Response): void {
  if (res.ok) return;
  reportBroadcastFailure(new Error(`/emit answered ${res.status}`), { status: res.status });
}
