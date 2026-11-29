import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { TokenError, verifyToken } from '../src/token';

// apps/analytics/src/lib/realtime-token.test.ts pins this same literal.
// Change the format and both tests fail together.
const GOLDEN =
  'v1.eyJzdWIiOiJhZG1pbiIsInJvb21zIjpbInZpc2l0b3JzIiwiaGVhbHRoIiwiYWkiLCJhY3Rpdml0eSJdLCJpYXQiOjE3MDAwMDAwMDAsImV4cCI6MTcwMDAwMDMwMH0.TooIbnZDhbBadO5NxeyLVU3JMYWqlCdBNYbsYQ40jSE';

const b64 = (s: string) => Buffer.from(s).toString('base64url');
function sign(payload: unknown, secret = 'test-secret') {
  const body = `v1.${b64(JSON.stringify(payload))}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}
function reason(fn: () => unknown) {
  try {
    fn();
  } catch (e) {
    return (e as TokenError).reason;
  }
  return 'none';
}

describe('verifyToken', () => {
  it('verifies the golden vector', () => {
    const claims = verifyToken(GOLDEN, 'test-secret', 1700000100);
    expect(claims).toEqual({
      sub: 'admin',
      rooms: ['visitors', 'health', 'ai', 'activity'],
      iat: 1700000000,
      exp: 1700000300,
    });
  });

  it('rejects a wrong secret as signature', () => {
    expect(reason(() => verifyToken(GOLDEN, 'other-secret', 1700000100))).toBe('signature');
    expect(reason(() => verifyToken(GOLDEN.slice(0, -4), 'test-secret', 1700000100))).toBe(
      'signature',
    );
  });

  it('rejects an expired token', () => {
    expect(reason(() => verifyToken(GOLDEN, 'test-secret', 1700000300))).toBe('expired');
  });

  it('rejects garbage, two parts, bad base64 and non-objects as malformed', () => {
    for (const bad of [undefined, 42, '', 'garbage', 'v1.abc', 'v2.a.b', 'v1.a.b.c']) {
      expect(reason(() => verifyToken(bad, 'test-secret', 1700000100))).toBe('malformed');
    }
    expect(reason(() => verifyToken('v1.!!!.sig', 'test-secret', 1700000100))).toBe('malformed');
    expect(reason(() => verifyToken(sign('text'), 'test-secret', 1700000100))).toBe('malformed');
    expect(reason(() => verifyToken(sign([1]), 'test-secret', 1700000100))).toBe('malformed');
    expect(
      reason(() =>
        verifyToken(sign({ sub: 'admin', rooms: 'x', iat: 1, exp: 2 }), 'test-secret', 0),
      ),
    ).toBe('malformed');
  });

  it('rejects another subject', () => {
    const t = sign({ sub: 'guest', rooms: ['ai'], iat: 1700000000, exp: 1700000300 });
    expect(reason(() => verifyToken(t, 'test-secret', 1700000100))).toBe('subject');
  });

  it('drops unknown rooms', () => {
    const t = sign({ sub: 'admin', rooms: ['ai', 'secrets', 7], iat: 1700000000, exp: 1700000300 });
    expect(verifyToken(t, 'test-secret', 1700000100).rooms).toEqual(['ai']);
  });
});
