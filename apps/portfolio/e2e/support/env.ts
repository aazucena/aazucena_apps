export const PORTFOLIO_PORT = 4329;
export const FAKE_STRAPI_PORT = 1339;
export const FAKE_STRAPI_URL = `http://127.0.0.1:${FAKE_STRAPI_PORT}`;

/**
 * Environment for the E2E `astro dev` server. Vite loads the developer's local
 * `.env` in every mode and only a variable set here wins over it, so every key
 * in `.env.example` (and every other key the server code reads) is pinned: empty
 * for secrets, DSNs and service URLs, the fake for Strapi. A guard test fails
 * when `.env.example` gains a key that is not listed here.
 */
export const E2E_ENV: Record<string, string> = {
  NODE_ENV: "development",
  // Read by astro.config.mjs to turn the dev toolbar off.
  E2E: "true",
  // Strapi: the fake server, with a throwaway token.
  STRAPI_URL: FAKE_STRAPI_URL,
  STRAPI_API_ENDPOINT: "/api",
  STRAPI_TOKEN: "e2e",
  STRAPI_API_TOKEN: "e2e",
  // Services the server could otherwise call for real.
  AI_GATEWAY_API_KEY: "",
  INTEL_ENGINE_URL: "",
  INTEL_ENGINE_API_KEY: "",
  ANALYTICS_URL: "",
  ANALYTICS_INGEST_URL: "",
  ANALYTICS_INGEST_SECRET: "",
  PUBLIC_ANALYTICS_API_URL: "",
  PUBLIC_INGESTION_SECRET_KEY: "",
  CLICKHOUSE_HOST: "",
  CLICKHOUSE_DB: "",
  CLICKHOUSE_INGEST_USER: "",
  CLICKHOUSE_INGEST_PASSWORD: "",
  CLICKHOUSE_VIEWER_USER: "",
  CLICKHOUSE_VIEWER_PASSWORD: "",
  PREVIEW_TOKEN: "",
  RECAPTCHA_SECRET_KEY: "",
  PUBLIC_RECAPTCHA_SITE_KEY: "",
  // Monitoring and analytics.
  SENTRY_DSN: "",
  SENTRY_AUTH_TOKEN: "",
  PUBLIC_SENTRY_DSN: "",
  PUBLIC_SENTRY_ORG: "",
  PUBLIC_SENTRY_PROJECT: "",
  PUBLIC_GOOGLE_ANALYTICS_ID: "",
  GOOGLE_SITE_VERIFICATION_ID: "",
  PUBLIC_VERCEL_ENV: "",
  VERCEL_ENV: "",
  // Behaviour.
  MAINTENANCE_MODE: "false",
  PUBLIC_USE_BRAIN_ENDPOINT: "true",
  PUBLIC_RIN_CHARACTER_SRC: "",
  PUBLIC_SITE_URL: "",
};
