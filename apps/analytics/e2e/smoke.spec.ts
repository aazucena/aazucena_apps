import { E2E_ADMIN_PASSWORD, allowConsole } from '@aazucena/config/playwright';
import {
  loginFlowFailures,
  routesFailures,
  statusPageFailures,
  wrongPasswordFailures,
} from './support/failures';
import { expect, test } from './support/test';

// Each group lists the failed responses its tests expect, by URL (see
// support/failures.ts); any other 4xx/5xx fails the test.
test.describe('analytics smoke', () => {
  test.describe('public page', () => {
    test.use({ expectedFailures: statusPageFailures });

    test('status page renders publicly', async ({ page }) => {
      const response = await page.goto('/status');
      expect(response?.status()).toBe(200);
      await expect(
        page.getByRole('heading', { level: 1, name: 'SYSTEM_INTEGRITY_LAB' }),
      ).toBeVisible();
      // ClickHouse is not reachable in E2E, so the check reports itself unavailable.
      await expect(page.getByText('Health Check Unavailable')).toBeVisible();
    });
  });

  test.describe('logged out', () => {
    // "Failed to fetch" is a fetch cut off when the test navigates to the next route.
    test.use({
      expectedFailures: routesFailures,
      allowConsole: allowConsole(/^Failed to fetch$/),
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
  });

  test.describe('login', () => {
    test.describe('with a wrong secret', () => {
      test.use({ expectedFailures: wrongPasswordFailures });

      test('a wrong secret is refused', async ({ page }) => {
        await page.goto('/');
        const key = page.locator('#auth-key');
        await key.fill('not-the-password');
        await page.getByRole('button', { name: 'Authenticate' }).click();
        await expect(page.getByText('▲ ACCESS_DENIED')).toBeVisible();
        await expect(key).toHaveValue('');
        await expect(page.getByRole('dialog', { name: 'Authentication required' })).toBeVisible();
      });
    });

    test.describe('with the right secret', () => {
      test.use({ expectedFailures: loginFlowFailures });

      test('the right secret shows the shell', async ({ page }) => {
        await page.goto('/');
        await page.locator('#auth-key').fill(E2E_ADMIN_PASSWORD);
        await page.getByRole('button', { name: 'Authenticate' }).click();
        await expect(page.getByRole('dialog', { name: 'Authentication required' })).toHaveCount(0);
        await expect(page.locator('nav[aria-label="Primary"]')).toBeVisible();
        // Without ClickHouse the panels say so instead of crashing.
        await expect(page.getByText('Trend data unavailable').first()).toBeVisible();
      });
    });
  });

  test('logs API needs a session', async ({ request }) => {
    const response = await request.get('/api/stats/logs');
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ error: 'Unauthorized' });
  });
});
