import { describe, expect, it } from 'vitest';
import { REALTIME_ROOMS, TOKEN_TTL_S, signRealtimeToken } from '../realtime-token';

// The websocket service pins this same literal in services/websocket/test/token.test.ts.
// Change the format and both tests fail together.
const GOLDEN =
  'v1.eyJzdWIiOiJhZG1pbiIsInJvb21zIjpbInZpc2l0b3JzIiwiaGVhbHRoIiwiYWkiLCJhY3Rpdml0eSJdLCJpYXQiOjE3MDAwMDAwMDAsImV4cCI6MTcwMDAwMDMwMH0.TooIbnZDhbBadO5NxeyLVU3JMYWqlCdBNYbsYQ40jSE';

describe('signRealtimeToken', () => {
  it('signs the golden vector', () => {
    expect(signRealtimeToken('test-secret', 1700000000000).token).toBe(GOLDEN);
  });

  it('expires five minutes after issue', () => {
    expect(TOKEN_TTL_S).toBe(300);
    expect(signRealtimeToken('test-secret', 1700000000000).expiresAt).toBe(1700000300000);
  });

  it('carries every room and the admin subject', () => {
    const { token } = signRealtimeToken('test-secret', 1700000000000);
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    expect(payload).toEqual({
      sub: 'admin',
      rooms: [...REALTIME_ROOMS],
      iat: 1700000000,
      exp: 1700000300,
    });
    expect(Object.keys(payload)).toEqual(['sub', 'rooms', 'iat', 'exp']);
  });
});
