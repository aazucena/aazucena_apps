import { allowConsole } from '@aazucena/config/playwright';
import { loggedOutFailures } from './support/failures';
import { expect, test } from './support/test';

test.use({
  expectedFailures: loggedOutFailures,
  allowConsole: allowConsole(/^Failed to fetch$/),
});

const OVERLAY = '[data-login-overlay]';

test('login overlay keeps focus inside', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('dialog', { name: 'Authentication required' })).toBeVisible();
  // The page behind the overlay is inert, so Tab reaches only the overlay's controls, or
  // leaves the document for the browser's own UI (activeElement is then <body>). Tab well
  // past the number of controls, in both directions, and require that it never lands on
  // the dashboard behind.
  const seen = new Set<string>();
  for (const key of ['Tab', 'Shift+Tab']) {
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press(key);
      const where = await page.evaluate((sel) => {
        const active = document.activeElement;
        if (!active || active === document.body) return 'body';
        return document.querySelector(sel)?.contains(active) ? 'overlay' : 'page';
      }, OVERLAY);
      expect(where, `${key} ${i + 1}`).not.toBe('page');
      if (where === 'overlay')
        seen.add(await page.evaluate(() => document.activeElement?.tagName ?? ''));
    }
  }
  // Both ways around the cycle reach the overlay's input, links and buttons.
  expect([...seen].sort()).toEqual(['A', 'BUTTON', 'INPUT']);
});

test('Show password toggles the field type', async ({ page }) => {
  await page.goto('/');
  const key = page.locator('#auth-key');
  await expect(key).toHaveAttribute('type', 'password');
  await page.getByRole('button', { name: 'Show password' }).focus();
  await page.keyboard.press('Enter');
  await expect(key).toHaveAttribute('type', 'text');
  const hide = page.getByRole('button', { name: 'Hide password' });
  await expect(hide).toBeFocused();
  await page.keyboard.press('Space');
  await expect(key).toHaveAttribute('type', 'password');
  await expect(page.getByRole('button', { name: 'Show password' })).toBeFocused();
});
