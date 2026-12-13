import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { E2E_ENV, WS_ENV } from '../support/env';

const EXAMPLE = fileURLToPath(new URL('../../.env.example', import.meta.url));

/** Keys listed in `.env.example` (commented lines are ignored). */
// eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed path to .env.example
const exampleKeys = readFileSync(EXAMPLE, 'utf8')
  .split('\n')
  .map((line) => /^([A-Z][A-Z0-9_]*)=/.exec(line)?.[1])
  .filter((key): key is string => key !== undefined);

describe('E2E dev server environment', () => {
  it('reads keys from .env.example', () => {
    expect(exampleKeys.length).toBeGreaterThan(10);
  });

  it.each(exampleKeys)('%s is pinned, so a local .env cannot leak in', (key) => {
    expect(Object.keys(E2E_ENV)).toContain(key);
  });

  it('pins no secret to a real-looking value', () => {
    const secrets = Object.entries({ ...E2E_ENV, ...WS_ENV }).filter(([key]) =>
      /KEY|SECRET|TOKEN|PASSWORD|DSN|AUTH/.test(key),
    );
    expect(secrets.length).toBeGreaterThan(5);
    for (const [key, value] of secrets) {
      expect(value === '' || value.startsWith('e2e-'), key).toBe(true);
    }
  });

  it('points ClickHouse and Strapi at a closed local port', () => {
    expect(E2E_ENV.CLICKHOUSE_HOST).toBe('http://127.0.0.1:1');
    expect(E2E_ENV.STRAPI_URL).toBe('http://127.0.0.1:1');
  });

  it("keeps the two services' shared secrets equal", () => {
    expect(E2E_ENV.WS_TOKEN_SECRET).toBe(WS_ENV.WS_TOKEN_SECRET);
    expect(E2E_ENV.WS_INTERNAL_SECRET).toBe(WS_ENV.WS_INTERNAL_SECRET);
  });

  it("allows the dashboard's own origin to reach the websocket service", () => {
    expect(WS_ENV.WS_CORS_ORIGINS).toBe('http://localhost:8089');
  });

  it('builds in its own directory, which git ignores', () => {
    expect(E2E_ENV.NEXT_DIST_DIR).toBe('.next-e2e');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed path to .gitignore
    const ignore = readFileSync(
      fileURLToPath(new URL('../../.gitignore', import.meta.url)),
      'utf8',
    );
    expect(ignore.split('\n')).toContain('/.next-e2e/');
  });
});
