import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
vi.mock('next/headers', () => ({ cookies: async () => ({ get }) }));

import { GET } from '../route';

beforeEach(() => {
  vi.stubEnv('ADMIN_SECRET', 'test-admin-secret');
  vi.stubEnv('WS_TOKEN_SECRET', 'test-token-secret');
  get.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

const withSession = (value: string) => get.mockReturnValue({ name: 'az_session', value });

/** A browser fetch from the dashboard itself. */
const sameOrigin = () =>
  new Request('https://analytics.test/api/realtime/token', {
    headers: { 'sec-fetch-site': 'same-origin' },
  });
const fromSite = (site?: string) =>
  new Request(
    'https://analytics.test/api/realtime/token',
    site ? { headers: { 'sec-fetch-site': site } } : {},
  );

describe('GET /api/realtime/token', () => {
  it('answers 401 without a session cookie', async () => {
    get.mockReturnValue(undefined);
    expect((await GET(sameOrigin())).status).toBe(401);
  });

  it('answers 401 for a wrong session cookie', async () => {
    withSession('wrong');
    expect((await GET(sameOrigin())).status).toBe(401);
  });

  it('answers 503 when WS_TOKEN_SECRET is unset', async () => {
    vi.stubEnv('WS_TOKEN_SECRET', '');
    withSession('test-admin-secret');
    expect((await GET(sameOrigin())).status).toBe(503);
  });

  it.each(['same-site', 'cross-site', 'none'])(
    'answers 403 to a %s request, even with a valid session',
    async (site) => {
      withSession('test-admin-secret');
      expect((await GET(fromSite(site))).status).toBe(403);
    },
  );

  it('answers 403 when Sec-Fetch-Site is missing outside development', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    withSession('test-admin-secret');
    expect((await GET(fromSite())).status).toBe(403);
  });

  it('accepts a missing Sec-Fetch-Site in development only', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    withSession('test-admin-secret');
    expect((await GET(fromSite())).status).toBe(200);
  });

  it('returns a token and its expiry for a valid session, uncached', async () => {
    withSession('test-admin-secret');
    const before = Date.now();
    const res = await GET(sameOrigin());
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = await res.json();
    expect(body.token).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(body.expiresAt).toBeGreaterThanOrEqual(before + 299_000);
    expect(body.expiresAt).toBeLessThanOrEqual(Date.now() + 301_000);
    // The lifetime lets the browser time the refresh without trusting its own clock.
    expect(body.ttlMs).toBe(300_000);
  });
});
