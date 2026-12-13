import type { QueryClient } from '@tanstack/react-query';
import type { LogEntry } from '@/components/logs/TelemetryFeed';

const STREAM_KEY = ['telemetry-stream'] as const;
const KEEP = 100;

/**
 * Puts a live signal at the head of the telemetry stream and refreshes the
 * summary. `@aazucena/hooks` keys the stream as `['telemetry-stream', baseUrl]`,
 * so the update matches by prefix; an exact `['telemetry-stream']` key reaches
 * no query and the live event never shows.
 */
export function recordSignal(queryClient: QueryClient, signal: LogEntry): void {
  queryClient.setQueriesData<LogEntry[]>({ queryKey: STREAM_KEY }, (old) =>
    old ? [signal, ...old].slice(0, KEEP) : [signal],
  );
  // The summary and trends refetch in the background.
  queryClient.invalidateQueries({ queryKey: ['system-summary'] });
}
