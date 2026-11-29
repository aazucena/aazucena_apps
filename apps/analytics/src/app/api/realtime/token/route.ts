import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, isValidSession } from '../../../../lib/session';
import { signRealtimeToken } from '../../../../lib/realtime-token';

export const runtime = 'nodejs'; // node:crypto
export const dynamic = 'force-dynamic';

/** Issues a short-lived websocket token to a logged-in dashboard session. */
export async function GET() {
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
