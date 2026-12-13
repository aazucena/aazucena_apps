import { describe, expect, it } from 'vitest';
import { isLocalUrl, unexpectedFailures } from '../network';
import { DEV_NOISE, isAllowedConsole, allowConsole } from '../errors';
import { viewportOptions } from '../media';
import { E2E_ADMIN_PASSWORD, E2E_ADMIN_SECRET, sessionCookie } from '../auth';

describe('isLocalUrl', () => {
  it.each([
    'http://localhost:4321/',
    'http://127.0.0.1:3000/a',
    'data:text/html,<p>x</p>',
    'blob:http://localhost:4321/abc',
    'about:blank',
  ])('allows %s', (url) => expect(isLocalUrl(url)).toBe(true));

  it.each([
    'https://fonts.googleapis.com/css',
    'https://localhost.evil.com/x',
    'https://example.com/x.png',
    'not a url',
  ])('blocks %s', (url) => expect(isLocalUrl(url)).toBe(false));
});

describe('isAllowedConsole', () => {
  it('allows text that matches a pattern', () => {
    expect(isAllowedConsole('[vite] connecting...', DEV_NOISE)).toBe(true);
    expect(
      isAllowedConsole(
        'Download the React DevTools for a better development experience',
        DEV_NOISE,
      ),
    ).toBe(true);
    expect(isAllowedConsole('boom', [/boom/])).toBe(true);
  });
  it('allows the known Vite lines but not Vite errors', () => {
    expect(isAllowedConsole('[vite] connecting...', DEV_NOISE)).toBe(true);
    expect(isAllowedConsole('[vite] connected.', DEV_NOISE)).toBe(true);
    expect(isAllowedConsole('[vite] Internal Server Error: boom', DEV_NOISE)).toBe(false);
  });
  it('rejects text that matches none', () => {
    expect(isAllowedConsole('Uncaught TypeError: x', DEV_NOISE)).toBe(false);
    expect(isAllowedConsole('boom', [])).toBe(false);
  });
});

describe('viewportOptions', () => {
  it('emulates the device for a phone, without a default browser type', () => {
    const o = viewportOptions('phone');
    expect(o.isMobile).toBe(true);
    expect(o.hasTouch).toBe(true);
    expect(o).not.toHaveProperty('defaultBrowserType');
    expect(o.viewport).toEqual({ width: 390, height: 664 });
  });
  it('gives only a viewport for a plain size', () => {
    expect(viewportOptions('laptop')).toEqual({ viewport: { width: 1280, height: 720 } });
  });
});

describe('allowConsole', () => {
  it('returns the [value, { option: true }] tuple Playwright reads, with DEV_NOISE first', () => {
    const extra = /^extra$/;
    expect(allowConsole(extra)).toEqual([[...DEV_NOISE, extra], { option: true }]);
  });

  it('is a tuple even with several patterns (a bare RegExp array is misread as one)', () => {
    const [value, options] = allowConsole(/a/, /b/) as unknown as [RegExp[], { option: boolean }];
    expect(value).toHaveLength(DEV_NOISE.length + 2);
    expect(options).toEqual({ option: true });
  });
});

describe('sessionCookie', () => {
  it('carries the throwaway secret for the base URL', () => {
    expect(sessionCookie('http://localhost:8089')).toEqual({
      name: 'az_session',
      value: E2E_ADMIN_SECRET,
      url: 'http://localhost:8089',
    });
  });
  it('uses throwaway values, not real secrets', () => {
    expect(E2E_ADMIN_PASSWORD).toBe('e2e-password');
    expect(E2E_ADMIN_SECRET).toBe('e2e-secret');
  });
});

describe('unexpectedFailures', () => {
  const seen = [
    { url: 'http://localhost:1/api/stats/logs?limit=100', status: 500 },
    { url: 'http://localhost:1/api/auth', status: 401 },
  ];

  it('returns every failure when nothing is expected', () => {
    expect(unexpectedFailures(seen, [])).toEqual(seen);
  });

  it('accepts a failure that matches by URL and status', () => {
    const left = unexpectedFailures(seen, [{ url: /\/api\/stats\//, status: 500 }]);
    expect(left).toEqual([seen[1]]);
  });

  it('rejects a matching URL with another status', () => {
    expect(unexpectedFailures(seen, [{ url: /\/api\/stats\//, status: 401 }])).toContainEqual(
      seen[0],
    );
  });

  it('matches any status when none is given', () => {
    expect(unexpectedFailures(seen, [{ url: /\/api\// }])).toEqual([]);
  });

  it('names a missing route', () => {
    const missing = { url: 'http://localhost:1/api/nope', status: 404 };
    expect(unexpectedFailures([missing], [{ url: /\/api\/stats\// }])).toEqual([missing]);
  });
});
