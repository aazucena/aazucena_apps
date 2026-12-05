import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { proxy } from '../proxy';

const SECRET = 'test-admin-secret';

function request(path: string, session?: string): NextRequest {
  const headers = session ? { cookie: `az_session=${session}` } : undefined;
  return new NextRequest(new URL(path, 'http://localhost:3000'), { headers });
}

afterEach(() => vi.unstubAllEnvs());

describe('proxy', () => {
  it('refuses the stats routes without a session', () => {
    vi.stubEnv('ADMIN_SECRET', SECRET);
    for (const path of ['/api/stats/logs', '/api/stats/journeys', '/api/stats/summary']) {
      expect(proxy(request(path)).status, path).toBe(401);
    }
  });

  it('serves the stats routes to a logged-in session', () => {
    vi.stubEnv('ADMIN_SECRET', SECRET);
    expect(proxy(request('/api/stats/logs', SECRET)).status).toBe(200);
  });

  it('keeps the public health route and status page open', () => {
    vi.stubEnv('ADMIN_SECRET', SECRET);
    expect(proxy(request('/api/health/public')).status).toBe(200);
    expect(proxy(request('/status')).status).toBe(200);
  });
});
