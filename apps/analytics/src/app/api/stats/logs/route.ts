import { mainClickhouseClient as clickhouse } from '@/lib/services';
import { NextResponse } from 'next/server';

export async function GET(req: Request) {
  try {
    // Stays on raw events: the latest 100 individual rows, which no summary holds.
    const resultSet = await clickhouse.query({
      query: `
        SELECT 
          id,
          event,
          timestamp,
          url,
          sessionId,
          country,
          data
        FROM telemetry_events
        ORDER BY timestamp DESC
        LIMIT 100
      `,
      format: 'JSONEachRow',
      abort_signal: req.signal,
    });

    const rawLogs = (await resultSet.json()) as any[];

    // Parse the 'data' string back into JSON objects
    const logs = rawLogs.map((log) => ({
      ...log,
      data:
        log.data && typeof log.data == 'string'
          ? JSON.parse(log.data)
          : {
              ...(log?.data ?? {}),
            },
    }));

    return NextResponse.json({
      success: true,
      data: logs,
    });
  } catch (error) {
    console.error('[STATS_LOGS_ERROR]', error);
    return NextResponse.json({ error: 'FAILED_TO_FETCH_LOGS' }, { status: 500 });
  }
}
