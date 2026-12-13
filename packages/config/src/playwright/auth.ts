import type { Page } from '@playwright/test';
import { test as base, expect, type Fixtures } from './fixtures';

/** Throwaway credentials for the analytics dev server under E2E; not secrets. */
export const E2E_ADMIN_PASSWORD = 'e2e-password';
export const E2E_ADMIN_SECRET = 'e2e-secret';
/** Cookie the analytics app checks (`SESSION_COOKIE` in `apps/analytics/src/lib/session.ts`). */
export const SESSION_COOKIE_NAME = 'az_session';

/** The session cookie for `baseURL`, as `context.addCookies` takes it. */
export function sessionCookie(baseURL: string): { name: string; value: string; url: string } {
  return { name: SESSION_COOKIE_NAME, value: E2E_ADMIN_SECRET, url: baseURL };
}

export interface AuthFixture {
  /** Starts a session without the login form: adds the session cookie to the page's context. */
  login(page: Page): Promise<void>;
}

export const test = base.extend<Fixtures & { auth: AuthFixture }>({
  auth: async ({ baseURL }, use) => {
    if (!baseURL) throw new Error('auth fixture: no baseURL in the Playwright config');
    await use({
      login: (page) => page.context().addCookies([sessionCookie(baseURL)]),
    });
  },
});

export { expect };
