import { createHmac, timingSafeEqual } from 'node:crypto';
import { ROOMS, type Room } from './channels';

export type TokenErrorReason = 'malformed' | 'signature' | 'expired' | 'subject';

export class TokenError extends Error {
  readonly reason: TokenErrorReason;

  constructor(reason: TokenErrorReason) {
    super(`invalid token: ${reason}`);
    this.name = 'TokenError';
    this.reason = reason;
  }
}

export interface TokenClaims {
  sub: 'admin';
  rooms: Room[];
  iat: number;
  exp: number;
}

const BASE64URL = /^[A-Za-z0-9_-]+$/;

/**
 * Verifies `v1.<payload>.<signature>`, signed by apps/analytics/src/lib/realtime-token.ts.
 * `nowS` is epoch seconds. Unknown room names are dropped from the result.
 */
export function verifyToken(token: unknown, secret: string, nowS: number): TokenClaims {
  if (typeof token !== 'string') throw new TokenError('malformed');
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') throw new TokenError('malformed');
  const [, payload, signature] = parts;
  if (!BASE64URL.test(payload) || !BASE64URL.test(signature)) throw new TokenError('malformed');

  const expected = createHmac('sha256', secret).update(`v1.${payload}`).digest();
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new TokenError('signature');
  }

  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    throw new TokenError('malformed');
  }
  if (typeof claims !== 'object' || claims === null || Array.isArray(claims)) {
    throw new TokenError('malformed');
  }
  const { sub, rooms, iat, exp } = claims as Record<string, unknown>;
  if (!Array.isArray(rooms) || !Number.isFinite(iat) || !Number.isFinite(exp)) {
    throw new TokenError('malformed');
  }
  if (sub !== 'admin') throw new TokenError('subject');
  if ((exp as number) <= nowS) throw new TokenError('expired');

  return {
    sub: 'admin',
    rooms: rooms.filter((r): r is Room => (ROOMS as readonly unknown[]).includes(r)),
    iat: iat as number,
    exp: exp as number,
  };
}
