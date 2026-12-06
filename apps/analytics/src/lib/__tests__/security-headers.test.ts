import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, securityHeaders, sentryReportUri } from '../security-headers';

const DSN = 'https://abc123@o42.ingest.sentry.io/987';

describe('security headers', () => {
  it('sends the safe set and only a report-only CSP', () => {
    const keys = securityHeaders().map((h) => h.key);
    expect(keys).toEqual([
      'X-Content-Type-Options',
      'Referrer-Policy',
      'Strict-Transport-Security',
      'X-Frame-Options',
      'Content-Security-Policy-Report-Only',
    ]);
    expect(keys).not.toContain('Content-Security-Policy');
  });

  it('builds the Sentry report-uri from the DSN', () => {
    expect(sentryReportUri(DSN)).toBe(
      'https://o42.ingest.sentry.io/api/987/security/?sentry_key=abc123',
    );
    expect(contentSecurityPolicy({ NEXT_PUBLIC_SENTRY_DSN: DSN })).toContain(
      'report-uri https://o42.ingest.sentry.io/api/987/security/?sentry_key=abc123',
    );
  });

  it('leaves out report-uri without a usable DSN', () => {
    for (const dsn of [
      undefined,
      '',
      'not a url',
      'https://o42.ingest.sentry.io/987',
      'https://k@h/abc',
    ]) {
      expect(sentryReportUri(dsn), String(dsn)).toBeNull();
      const csp = contentSecurityPolicy({ NEXT_PUBLIC_SENTRY_DSN: dsn });
      expect(csp).not.toContain('report-uri');
    }
  });

  it('allows the realtime server over http and ws', () => {
    const csp = contentSecurityPolicy({
      NEXT_PUBLIC_WS_SERVER: 'https://ws.example.dev',
    });
    expect(csp).toContain('https://ws.example.dev wss://ws.example.dev');
    expect(contentSecurityPolicy({})).not.toContain('wss:');
  });

  it('forbids framing and plugins', () => {
    const csp = contentSecurityPolicy({});
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });
});
