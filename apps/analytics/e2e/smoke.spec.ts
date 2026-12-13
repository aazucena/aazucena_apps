import { E2E_ADMIN_PASSWORD, allowConsole } from '@aazucena/config/playwright';
import { expect, test } from './support/test';

// Chromium logs one line per failed request and the line carries no URL. Three
// causes are expected here, and all three are the app working as built:
// - 401: the dashboard shell mounts its data hooks and the form watcher behind
//   the login overlay, and /api/auth answers a wrong password with 401;
// - 500: ClickHouse and Strapi are unreachable, so their routes fail;
// - "Failed to fetch": a fetch cut off when the test navigates away.
const EXPECTED_FAILURES = [
  /^Failed to load resource: the server responded with a status of (401|404|500) /,
  /^Failed to fetch$/,
];
test.use({ allowConsole: allowConsole(...EXPECTED_FAILURES) });

test.describe('analytics smoke', () => {
  test('status page renders publicly', async ({ page }) => {
    const response = await page.goto('/status');
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { level: 1, name: 'SYSTEM_INTEGRITY_LAB' }),
    ).toBeVisible();
    // ClickHouse is not reachable in E2E, so the check reports itself unavailable.
    await expect(page.getByText('Health Check Unavailable')).toBeVisible();
  });

  test('dashboard routes show the login overlay', async ({ page }) => {
    for (const path of ['/', '/traffic', '/ai/trajectories']) {
      await page.goto(path);
      await expect(
        page.getByRole('dialog', { name: 'Authentication required' }),
        path,
      ).toBeVisible();
    }
  });

  test('a wrong secret is refused', async ({ page }) => {
    await page.goto('/');
    const key = page.locator('#auth-key');
    await key.fill('not-the-password');
    await page.getByRole('button', { name: 'Authenticate' }).click();
    await expect(page.getByText('▲ ACCESS_DENIED')).toBeVisible();
    await expect(key).toHaveValue('');
    await expect(page.getByRole('dialog', { name: 'Authentication required' })).toBeVisible();
  });

  test('the right secret shows the shell', async ({ page }) => {
    await page.goto('/');
    await page.locator('#auth-key').fill(E2E_ADMIN_PASSWORD);
    await page.getByRole('button', { name: 'Authenticate' }).click();
    await expect(page.getByRole('dialog', { name: 'Authentication required' })).toHaveCount(0);
    await expect(page.locator('nav[aria-label="Primary"]')).toBeVisible();
    // Without ClickHouse the panels say so instead of crashing.
    await expect(page.getByText('Trend data unavailable').first()).toBeVisible();
  });

  test('logs API needs a session', async ({ request }) => {
    const response = await request.get('/api/stats/logs');
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ error: 'Unauthorized' });
  });
});
