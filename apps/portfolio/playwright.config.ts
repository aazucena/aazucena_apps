import { createPlaywrightConfig } from "@aazucena/config/playwright";
import { E2E_ENV, FAKE_STRAPI_PORT, FAKE_STRAPI_URL } from "./e2e/support/env";

const PORTFOLIO_PORT = 4329;

export default createPlaywrightConfig({
  port: PORTFOLIO_PORT,
  // Vitest guard tests live in e2e/__tests__; only *.spec.ts files are E2E.
  testMatch: "**/*.spec.ts",
  // Settles Vite's dependency cache so a cold start cannot 504 mid-test.
  globalSetup: "./e2e/support/warm-up.ts",
  webServer: [
    {
      command: "node e2e/support/fake-strapi.ts",
      url: `${FAKE_STRAPI_URL}/__health`,
      env: { FAKE_STRAPI_PORT: String(FAKE_STRAPI_PORT) },
      // Show the fake's `miss` lines in the test output.
      stdout: "pipe",
    },
    {
      // --ignore-lock keeps the server in the foreground under Playwright's
      // webServer (no lock file left behind, nothing to stop by hand). It also
      // stops Astro backgrounding itself when it detects an AI agent.
      command: `astro dev --port ${PORTFOLIO_PORT} --ignore-lock`,
      url: `http://localhost:${PORTFOLIO_PORT}/api/health`,
      // Pins every env key so the local .env cannot leak in (see env.ts).
      env: E2E_ENV,
    },
  ],
});
