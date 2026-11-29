import { createHmac } from 'node:crypto';
import type { Config } from '../src/config';

export const SECRET = 'test-token-secret';
export const ALL_ROOMS = ['visitors', 'health', 'ai', 'activity'];

export const config: Config = {
  env: 'production',
  port: 0,
  internalSecret: 'test-internal-secret',
  tokenSecret: SECRET,
  corsOrigins: ['http://localhost:3000'],
};

/** Signs `v1.<payload>.<signature>` itself, so the tests pin the wire format. */
export function mint(
  opts: { ttlS?: number; rooms?: string[]; secret?: string; sub?: string } = {},
) {
  const iat = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      sub: opts.sub ?? 'admin',
      rooms: opts.rooms ?? ALL_ROOMS,
      iat,
      exp: iat + (opts.ttlS ?? 300),
    }),
  ).toString('base64url');
  const signature = createHmac('sha256', opts.secret ?? SECRET)
    .update(`v1.${payload}`)
    .digest('base64url');
  return `v1.${payload}.${signature}`;
}
