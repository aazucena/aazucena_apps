import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { recordSignal } from '../realtime-signal';
import type { LogEntry } from '@/components/logs/TelemetryFeed';

const log = (id: string): LogEntry => ({
  id,
  event: 'Page View',
  timestamp: '2026-12-13T00:00:00.000Z',
  url: `/${id}`,
  sessionId: 's_1',
});

describe('recordSignal', () => {
  it('adds the log to the stream query whatever its base URL key', () => {
    // @aazucena/hooks keys the stream as ['telemetry-stream', baseUrl].
    const client = new QueryClient();
    client.setQueryData(['telemetry-stream', 'https://dash.example'], [log('old')]);
    recordSignal(client, log('new'));
    const data = client.getQueryData<LogEntry[]>(['telemetry-stream', 'https://dash.example']);
    expect(data?.map((l) => l.id)).toEqual(['new', 'old']);
  });

  it('keeps the newest 100 logs', () => {
    const client = new QueryClient();
    const key = ['telemetry-stream', ''];
    client.setQueryData(
      key,
      Array.from({ length: 100 }, (_, i) => log(`old-${i}`)),
    );
    recordSignal(client, log('new'));
    const data = client.getQueryData<LogEntry[]>(key) ?? [];
    expect(data).toHaveLength(100);
    expect(data[0]?.id).toBe('new');
    expect(data.at(-1)?.id).toBe('old-98');
  });

  it('leaves other queries alone', () => {
    const client = new QueryClient();
    client.setQueryData(['user-journeys'], ['x']);
    recordSignal(client, log('new'));
    expect(client.getQueryData(['user-journeys'])).toEqual(['x']);
  });
});
