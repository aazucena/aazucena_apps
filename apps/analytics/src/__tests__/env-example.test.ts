import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { envVarsDeclared, envVarsRead, undeclaredEnvVars } from '@aazucena/config/env-usage';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
// Read at build time: the source tree plus the root config files.
const scanned = [
  resolve(appRoot, 'src'),
  resolve(appRoot, 'next.config.ts'),
  resolve(appRoot, 'sentry.client.config.ts'),
  resolve(appRoot, 'sentry.server.config.ts'),
  resolve(appRoot, 'playwright.config.ts'),
  resolve(appRoot, 'vitest.config.ts'),
];
const declared = envVarsDeclared(resolve(appRoot, '.env.example'));

// Names read in code that .env.example leaves out on purpose (beyond the shared
// platform allowlist in @aazucena/config/env-usage).
const ALLOWED: string[] = [
  // Injected from package.json by next.config.ts at build time; .env.example says not to set it.
  'NEXT_PUBLIC_APP_VERSION',
  // Set only by the E2E run (e2e/support/env.ts) to build in .next-e2e; never in a real .env.
  'NEXT_DIST_DIR',
];

describe('apps/analytics .env.example', () => {
  it('every env var the app reads is in .env.example', () => {
    const missing = undeclaredEnvVars(envVarsRead(scanned), declared, ALLOWED);
    expect(missing).toEqual([]);
  });

  it('the check fails when a declared name is removed', () => {
    const read = envVarsRead(scanned);
    expect(read.has('CLICKHOUSE_HOST')).toBe(true);
    const trimmed = new Set(declared);
    trimmed.delete('CLICKHOUSE_HOST');
    expect(undeclaredEnvVars(read, trimmed, ALLOWED)).toContain('CLICKHOUSE_HOST');
  });
});
