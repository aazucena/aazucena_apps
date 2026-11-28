import { mainClickhouseClient as clickhouse } from '@/lib/services';
import { NextResponse } from 'next/server';
import { summarizeHealth, type HealthRow } from '@/lib/health-summary';

export const dynamic = 'force-dynamic';
export const runtime = 'edge';

/**
 * 🌐 PUBLIC HEALTH API
 * Provides a sanitized, unauthenticated view of system integrity.
 */
export async function GET() {
  try {
    // Latest row per reported name in the window. Grouping (not LIMIT) keeps every
    // service however many rows the window holds; summarizeHealth folds old names.
    const healthQuery = `
      SELECT
        service,
        argMax(status, timestamp) AS status,
        argMax(latency_ms, timestamp) AS latency_ms,
        max(timestamp) AS timestamp
      FROM analytics.system_integrity
      WHERE timestamp >= subtractMinutes(now(), 15)
      GROUP BY service
    `;

    const resultSet = await clickhouse.query({ query: healthQuery, format: 'JSONEachRow' });
    const rows = (await resultSet.json()) as HealthRow[];
    const { overall, label, services } = summarizeHealth(rows);

    return NextResponse.json(
      {
        success: true,
        system: {
          overall,
          label,
          timestamp: new Date().toISOString(),
        },
        services,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=30',
        },
      },
    );
  } catch (error) {
    console.error('[PUBLIC_HEALTH_ERROR]', error);
    return NextResponse.json(
      {
        success: false,
        system: { overall: 'UNKNOWN', label: 'Health Check Unavailable' },
      },
      { status: 500 },
    );
  }
}
