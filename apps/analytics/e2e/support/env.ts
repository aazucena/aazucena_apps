import { E2E_ADMIN_PASSWORD, E2E_ADMIN_SECRET } from '@aazucena/config/playwright';

export const ANALYTICS_PORT = 8089;
export const WS_PORT = 3089;
/** 127.0.0.1 on both sides: the browser, the dev server and the test's `request` all accept it. */
export const WS_BASE_URL = `http://127.0.0.1:${WS_PORT}`;
/** The page's origin; baseURL is `http://localhost:<port>`, so the CORS origin must match it. */
export const ANALYTICS_ORIGIN = `http://localhost:${ANALYTICS_PORT}`;
export const WS_TOKEN_SECRET = 'e2e-ws';
export const WS_INTERNAL_SECRET = 'e2e-internal';

/** Environment for the websocket service under E2E (`services/websocket/src/config.ts`). */
export const WS_ENV: Record<string, string> = {
  WS_ENV: 'development',
  WS_PORT: String(WS_PORT),
  WS_TOKEN_SECRET,
  WS_INTERNAL_SECRET,
  WS_CORS_ORIGINS: ANALYTICS_ORIGIN,
};

/**
 * Environment for the E2E `next dev` server. Next loads the developer's local
 * `.env` but never overrides a variable already in the process environment, so
 * every key in `.env.example` (and every other key the server reads) is pinned:
 * empty for secrets, DSNs and service URLs, a throwaway for what the tests use.
 * A guard test fails when `.env.example` gains a key that is not listed here.
 */
export const E2E_ENV: Record<string, string> = {
  NODE_ENV: 'development',
  // A separate build directory (see next.config.ts), so a developer's own `next dev` cannot clash.
  NEXT_DIST_DIR: '.next-e2e',
  // ClickHouse: nothing listens on port 1, so every query fails fast and the
  // pages show their "unavailable" states.
  CLICKHOUSE_HOST: 'http://127.0.0.1:1',
  CLICKHOUSE_DB: '',
  CLICKHOUSE_VIEWER_USER: '',
  CLICKHOUSE_VIEWER_PASSWORD: '',
  CLICKHOUSE_INGEST_USER: '',
  CLICKHOUSE_INGEST_PASSWORD: '',
  CLICKHOUSE_USER: '',
  CLICKHOUSE_PASSWORD: '',
  // Ingestion and self-telemetry: off.
  INGESTION_SECRET_KEY: '',
  NEXT_PUBLIC_ANALYTICS_API_URL: '',
  ANALYTICS_SECRET_KEY: '',
  INTERNAL_INGEST_URL: '',
  CORS_ALLOWED_ORIGIN: ANALYTICS_ORIGIN,
  // Dashboard login.
  ADMIN_PASSWORD: E2E_ADMIN_PASSWORD,
  ADMIN_SECRET: E2E_ADMIN_SECRET,
  // The real websocket service on its own port (E2E_ENV.WS_URL is its /emit endpoint).
  NEXT_PUBLIC_WS_SERVER: WS_BASE_URL,
  WS_URL: `${WS_BASE_URL}/emit`,
  WS_TOKEN_SECRET,
  WS_INTERNAL_SECRET,
  // AI.
  AI_GATEWAY_URL: '',
  AI_GATEWAY_API_KEY: '',
  LANGCHAIN_TRACING_V2: 'false',
  LANGCHAIN_ENDPOINT: '',
  LANGCHAIN_API_KEY: '',
  LANGCHAIN_PROJECT: '',
  // Webhooks.
  VERCEL_LOG_DRAIN_SECRET: '',
  STRIPE_WEBHOOK_SECRET: '',
  KOFI_WEBHOOK_SECRET: '',
  SENTRY_WEBHOOK_SECRET: '',
  // Sentry.
  NEXT_PUBLIC_SENTRY_DSN: '',
  SENTRY_ORG: '',
  SENTRY_PROJECT: '',
  SENTRY_AUTH_TOKEN: '',
  SENTRY_URL: '',
  // Strapi and email.
  STRAPI_URL: 'http://127.0.0.1:1',
  STRAPI_API_ENDPOINT: '/api',
  STRAPI_API_TOKEN: '',
  RESEND_API_KEY: '',
  RESEND_FROM_EMAIL: '',
  // Other keys a developer's .env may carry.
  PORT: String(ANALYTICS_PORT),
  NEXT_PUBLIC_API_HOST: '',
  NEXT_PUBLIC_API_ENDPOINT: '',
};
