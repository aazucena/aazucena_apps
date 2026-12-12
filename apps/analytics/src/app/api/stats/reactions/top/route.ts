import { NextResponse } from 'next/server';
import { mainClickhouseClient } from '@/lib/services';

const CACHE_CONTROL = 'public, s-maxage=3600, stale-while-revalidate=86400';

/**
 * Public: the emoji visitors add most to Rin's answers, last 30 days, top 8.
 * One vote per answer per emoji: count is the number of answers that got the emoji added,
 * so one token churning add and remove counts once. Adds only (a later remove does not
 * subtract). Emoji and counts only, no ids. services/clickhouse
 * tests/reaction-queries.test.sh runs this query.
 * Ties break on the emoji so the order is stable.
 */
export async function GET(req: Request) {
  try {
    const res = await mainClickhouseClient.query({
      query: `
        SELECT emoji, uniqExact(trajectory_id) AS count
        FROM analytics.visitor_reactions_log
        WHERE action = 'add' AND emoji != '' AND at >= now64(3) - INTERVAL 30 DAY
        GROUP BY emoji
        ORDER BY count DESC, emoji ASC
        LIMIT 8
      `,
      format: 'JSONEachRow',
      abort_signal: req.signal,
    });
    const rows = (await res.json()) as Array<{ emoji: string; count: number | string }>;
    // ClickHouse sends UInt64 as a string in JSON.
    const emojis = rows.slice(0, 8).map((r) => ({ emoji: r.emoji, count: Number(r.count) }));
    return NextResponse.json({ emojis }, { headers: { 'Cache-Control': CACHE_CONTROL } });
  } catch (error) {
    console.error('[Reactions-Top-API] Error:', error);
    return NextResponse.json({ emojis: [] }, { status: 200 });
  }
}
