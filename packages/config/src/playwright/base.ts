import { devices, type PlaywrightTestConfig } from '@playwright/test';
import { VIEWPORTS } from '../viewports';

const CI = !!process.env.CI;

/**
 * Shared Playwright configuration base: Chromium only, laptop viewport.
 * Tests tagged `@slow` run only with `E2E_FULL=1`.
 */
export const baseConfig: PlaywrightTestConfig = {
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 2 : 0,
  workers: process.env.E2E_WORKERS ? Number(process.env.E2E_WORKERS) : CI ? 1 : 2,
  ...(process.env.E2E_FULL === '1' ? {} : { grepInvert: /@slow/ }),
  reporter: CI
    ? [
        ['junit', { outputFile: 'test-results/junit.xml' }],
        ['html', { open: 'never' }],
      ]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    trace: 'on-first-retry',
    serviceWorkers: 'block',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: VIEWPORTS.laptop.width, height: VIEWPORTS.laptop.height },
      },
    },
  ],
};
