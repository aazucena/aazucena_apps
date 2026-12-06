import { describe, expect, it } from 'vitest';
import { securityHeaders } from '../security-headers';

describe('security headers', () => {
  it('sends the safe header set', () => {
    expect(securityHeaders()).toEqual([
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
      { key: 'X-Frame-Options', value: 'DENY' },
    ]);
  });
});
