import { createHmac } from 'node:crypto';

export const REALTIME_ROOMS = ['visitors', 'health', 'ai', 'activity'] as const;
export const TOKEN_TTL_S = 300;

/**
 * Signs `v1.<payload>.<signature>` for the websocket service
 * (services/websocket/src/token.ts verifies it). Payload key order is fixed so
 * the golden test vector stays stable. `expiresAt` is epoch milliseconds.
 */
export function signRealtimeToken(
  secret: string,
  nowMs: number,
): { token: string; expiresAt: number } {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + TOKEN_TTL_S;
  const payload = Buffer.from(
    JSON.stringify({ sub: 'admin', rooms: [...REALTIME_ROOMS], iat, exp }),
  ).toString('base64url');
  const body = `v1.${payload}`;
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return { token: `${body}.${signature}`, expiresAt: exp * 1000 };
}
