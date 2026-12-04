import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, isValidSession } from '../../../../lib/session';
import { signRealtimeToken } from '../../../../lib/realtime-token';

export const runtime = 'nodejs'; // node:crypto
export const dynamic = 'force-dynamic';

/**
 * True for a fetch from the dashboard's own origin. aazucena.com is same-site
 * with the analytics host, so the session cookie alone would let a page there
 * read a token. Browsers always send `Sec-Fetch-Site` on fetch; a missing header
 * passes only under `next dev`, for clients like curl.
 */
function isSameOrigin(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site === null) return process.env.NODE_ENV === 'development';
  return site === 'same-origin';
}

/** Issues a short-lived websocket token to a logged-in dashboard session. */
export async function GET(request: Request) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!isValidSession(session)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const secret = process.env.WS_TOKEN_SECRET;
  if (!secret) {
    return NextResponse.json({ error: 'Realtime not configured' }, { status: 503 });
  }

  return NextResponse.json(signRealtimeToken(secret, Date.now()), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
