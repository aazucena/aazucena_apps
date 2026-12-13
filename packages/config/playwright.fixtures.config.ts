import { defineConfig, devices } from '@playwright/test';

/** Throwaway config for the fixture proofs: no app, no web server. */
export default defineConfig({
  testDir: 'src/playwright/__tests__',
  testMatch: '*.e2e.ts',
  reporter: 'list',
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
