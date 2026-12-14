import type { Page } from '@playwright/test';
import { allowConsole } from '@aazucena/config/playwright';
import {
  loggedInFailures,
  loggedOutFailures,
  statusPageFailures,
  trajectoriesFailures,
} from './support/failures';
import { expect, test } from './support/test';

const MODES = ['light', 'dark'] as const;
type Mode = (typeof MODES)[number];

/** Stores the theme the app reads (`themeInit` in app/layout.tsx) and matches the media query. */
async function setMode(page: Page, mode: Mode): Promise<void> {
  await page.addInitScript((m) => localStorage.setItem('theme', m), mode);
  // Same as the shared `useMedia`, called directly: the react-hooks lint rule reads that name as a hook.
  await page.emulateMedia({ colorScheme: mode });
}

/** Fails the test when <html> is not in the mode under test, so it can't pass in the wrong one. */
async function expectMode(page: Page, mode: Mode): Promise<void> {
  const html = page.locator('html');
  if (mode === 'dark') await expect(html).toHaveClass(/\bdark\b/);
  else await expect(html).not.toHaveClass(/\bdark\b/);
}

// "Failed to fetch" is a dashboard fetch cut off when the test ends. The public
// status page needs no allowance.
const CUT_OFF_FETCH = allowConsole(/^Failed to fetch$/);

for (const mode of MODES) {
  test.describe(`${mode} mode`, () => {
    test.describe('public page', () => {
      test.use({ expectedFailures: statusPageFailures });

      test(`/status has no serious violations (${mode})`, async ({ page, axe }) => {
        await setMode(page, mode);
        await page.goto('/status');
        await expect(
          page.getByRole('heading', { level: 1, name: 'SYSTEM_INTEGRITY_LAB' }),
        ).toBeVisible();
        await expectMode(page, mode);
        await axe.check();
      });
    });

    test.describe('logged out', () => {
      test.use({ expectedFailures: loggedOutFailures, allowConsole: CUT_OFF_FETCH });

      test(`the login overlay has no serious violations (${mode})`, async ({ page, axe }) => {
        await setMode(page, mode);
        await page.goto('/');
        await expect(page.getByRole('dialog', { name: 'Authentication required' })).toBeVisible();
        await expectMode(page, mode);
        await axe.check();
      });
    });

    test.describe('logged in', () => {
      const surfaces = [
        { path: '/', failures: loggedInFailures },
        { path: '/ai/trajectories', failures: trajectoriesFailures },
      ];
      for (const { path, failures } of surfaces) {
        test.describe(path, () => {
          // Each page declares only the failed responses it produces.
          test.use({ expectedFailures: failures, allowConsole: CUT_OFF_FETCH });

          test(`${path} has no serious violations (${mode})`, async ({ page, axe, auth }) => {
            await auth.login(page);
            await setMode(page, mode);
            await page.goto(path);
            await expect(page.locator('nav[aria-label="Primary"]')).toBeVisible();
            await expect(page.getByRole('dialog', { name: 'Authentication required' })).toHaveCount(
              0,
            );
            await expectMode(page, mode);
            await axe.check();
          });
        });
      }
    });
  });
}
