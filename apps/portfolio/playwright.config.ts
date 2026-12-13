import { createPlaywrightConfig } from "@aazucena/config/playwright";

const PORTFOLIO_PORT = 4329;
const FAKE_STRAPI_PORT = 1339;

export default createPlaywrightConfig({
  port: PORTFOLIO_PORT,
  // Vitest guard tests live in e2e/__tests__; only *.spec.ts files are E2E.
  testMatch: "**/*.spec.ts",
  webServer: [
    {
      command: "node e2e/support/fake-strapi.ts",
      url: `http://localhost:${FAKE_STRAPI_PORT}/__health`,
      env: { FAKE_STRAPI_PORT: String(FAKE_STRAPI_PORT) },
      // Show the fake's `miss` lines in the test output.
      stdout: "pipe",
    },
    {
      // --ignore-lock keeps Astro in the foreground (it backgrounds itself when it
      // detects an AI agent) and lets this run beside a developer's own dev server.
      command: `astro dev --port ${PORTFOLIO_PORT} --ignore-lock`,
      url: `http://localhost:${PORTFOLIO_PORT}/api/health`,
      env: {
        STRAPI_URL: `http://localhost:${FAKE_STRAPI_PORT}`,
        STRAPI_TOKEN: "e2e",
        PUBLIC_ANALYTICS_API_URL: "",
        PUBLIC_SENTRY_DSN: "",
        PUBLIC_USE_BRAIN_ENDPOINT: "true",
        INTEL_ENGINE_URL: "",
      },
    },
  ],
});
