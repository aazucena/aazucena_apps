import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const get = vi.fn();
vi.mock('next/headers', () => ({ cookies: async () => ({ get }) }));

import { GET } from './route';

beforeEach(() => {
  vi.stubEnv('ADMIN_SECRET', 'test-admin-secret');
  vi.stubEnv('WS_TOKEN_SECRET', 'test-token-secret');
  get.mockReset();
});
afterEach(() => vi.unstubAllEnvs());

const withSession = (value: string) => get.mockReturnValue({ name: 'az_session', value });

describe('GET /api/realtime/token', () => {
  it('answers 401 without a session cookie', async () => {
    get.mockReturnValue(undefined);
    expect((await GET()).status).toBe(401);
  });

  it('answers 401 for a wrong session cookie', async () => {
    withSession('wrong');
    expect((await GET()).status).toBe(401);
  });

  it('answers 503 when WS_TOKEN_SECRET is unset', async () => {
    vi.stubEnv('WS_TOKEN_SECRET', '');
    withSession('test-admin-secret');
    expect((await GET()).status).toBe(503);
  });

  it('returns a token and its expiry for a valid session, uncached', async () => {
    withSession('test-admin-secret');
    const before = Date.now();
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const body = await res.json();
    expect(body.token).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(body.expiresAt).toBeGreaterThanOrEqual(before + 299_000);
    expect(body.expiresAt).toBeLessThanOrEqual(Date.now() + 301_000);
  });
});
