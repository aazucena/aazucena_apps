import { createPlaywrightConfig } from '@aazucena/config/playwright';
import { ANALYTICS_PORT, E2E_ENV, WS_ENV, WS_BASE_URL } from './e2e/support/env';

export default createPlaywrightConfig({
  port: ANALYTICS_PORT,
  // Vitest guard tests live in e2e/__tests__; only *.spec.ts files are E2E.
  testMatch: '**/*.spec.ts',
  webServer: [
    {
      // The real websocket service, without watch mode.
      command: 'pnpm exec tsx src/index.ts',
      cwd: '../../services/websocket',
      url: `${WS_BASE_URL}/health`,
      env: WS_ENV,
    },
    {
      // Same heap cap as the `dev` script; the port is dedicated to E2E.
      command: `NODE_OPTIONS='--max-old-space-size=1536' next dev -p ${ANALYTICS_PORT}`,
      url: `http://localhost:${ANALYTICS_PORT}/status`,
      // Pins every env key so the local .env cannot leak in (see env.ts).
      env: E2E_ENV,
    },
  ],
});
