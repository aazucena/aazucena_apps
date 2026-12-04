import { createHmac } from 'node:crypto';
import { REALTIME_ROOMS } from './realtime-rooms';

export { REALTIME_ROOMS };
export const TOKEN_TTL_S = 300;

/**
 * Signs `v1.<payload>.<signature>` for the websocket service
 * (services/websocket/src/token.ts verifies it). Payload key order is fixed so
 * the golden test vector stays stable. `expiresAt` is epoch milliseconds on
 * the server's clock; `ttlMs` is the lifetime, which the browser times the
 * refresh from because its own clock may disagree.
 */
export function signRealtimeToken(
  secret: string,
  nowMs: number,
): { token: string; expiresAt: number; ttlMs: number } {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + TOKEN_TTL_S;
  const payload = Buffer.from(
    JSON.stringify({ sub: 'admin', rooms: [...REALTIME_ROOMS], iat, exp }),
  ).toString('base64url');
  const body = `v1.${payload}`;
  const signature = createHmac('sha256', secret).update(body).digest('base64url');
  return { token: `${body}.${signature}`, expiresAt: exp * 1000, ttlMs: TOKEN_TTL_S * 1000 };
}
