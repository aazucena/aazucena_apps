import { mainClickhouseClient as clickhouse } from '@/lib/services';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    const sessionId = searchParams.get('sessionId');

    // Stays on raw events: the session view returns individual rows and the list is
    // grouped by sessionId (min/max timestamp, anyLast, groupUniqArray); no summary
    // table keeps sessions.
    if (sessionId) {
      // 1. Fetch details for a specific session
      const resultSet = await clickhouse.query({
        // path(): origin and query removed; trailing slash trimmed. Same rule as
        // normalizeUrlPath in lib/url-path.ts. join_use_nulls makes a step with no
        // content row carry null title and content_type; an empty url (a non-navigation
        // event) has no path and never joins.
        query: `
          SELECT
            e.id AS id,
            e.event AS event,
            e.timestamp AS timestamp,
            e.url AS url,
            e.country AS country,
            e.device_type AS device_type,
            e.os AS os,
            e.browser AS browser,
            e.data AS data,
            c.title AS title,
            c.content_type AS content_type
          FROM (
            SELECT
              id, event, timestamp, url, country, device_type, os, browser, data,
              if(url = '', NULL, if(path(url) IN ('', '/'), '/', trimRight(path(url), '/'))) AS url_path
            FROM analytics.telemetry_events
            WHERE sessionId = {sid:String}
            ORDER BY timestamp ASC
            LIMIT 1000
          ) AS e
          LEFT JOIN analytics.content AS c FINAL ON c.url = e.url_path
          ORDER BY e.timestamp ASC
        `,
        query_params: { sid: sessionId },
        clickhouse_settings: { join_use_nulls: 1 },
        format: 'JSONEachRow',
        abort_signal: req.signal,
      });

      // data is Map(String, String): it arrives as an object.
      const events = (await resultSet.json()) as any[];

      return NextResponse.json({
        success: true,
        data: {
          sessionId,
          events,
        },
      });
    }

    // 2. Fetch list of recent unique journeys
    const resultSet = await clickhouse.query({
      query: `
        SELECT 
          sessionId,
          count() as event_count,
          min(timestamp) as start_time,
          max(timestamp) as end_time,
          anyLast(country) as country,
          anyLast(device_type) as device,
          anyLast(browser) as browser,
          groupUniqArray(event) as unique_events
        FROM analytics.telemetry_events
        GROUP BY sessionId
        ORDER BY end_time DESC
        LIMIT 50
      `,
      format: 'JSONEachRow',
      abort_signal: req.signal,
    });

    const journeys = (await resultSet.json()) as any[];

    return NextResponse.json({
      success: true,
      data: journeys,
    });
  } catch (error) {
    console.error('[STATS_JOURNEYS_ERROR]', error);
    return NextResponse.json({ error: 'FAILED_TO_FETCH_JOURNEYS' }, { status: 500 });
  }
}
