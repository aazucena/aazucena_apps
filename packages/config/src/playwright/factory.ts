import { defineConfig, type PlaywrightTestConfig } from '@playwright/test';
import { baseConfig } from './base';

type WebServer = NonNullable<PlaywrightTestConfig['webServer']>;
type WebServerEntry = Exclude<WebServer, unknown[]>;

export type CreatePlaywrightConfigOptions = Partial<PlaywrightTestConfig> & {
  /** Dev server port; becomes `use.baseURL`. */
  port: number;
  webServer: PlaywrightTestConfig['webServer'];
};

function withDefaults(entry: WebServerEntry): WebServerEntry {
  return { reuseExistingServer: false, ...entry };
}

/**
 * Playwright config factory for an app's E2E suite.
 * Keeps the base projects unless given; every web server defaults to
 * `reuseExistingServer: false`.
 */
export function createPlaywrightConfig(
  options: CreatePlaywrightConfigOptions,
): PlaywrightTestConfig {
  const { port, webServer, ...rest } = options;
  return defineConfig({
    ...baseConfig,
    timeout: 180_000,
    ...rest,
    use: {
      ...baseConfig.use,
      baseURL: `http://localhost:${port}`,
      ...rest.use,
    },
    webServer: Array.isArray(webServer)
      ? webServer.map(withDefaults)
      : webServer
        ? withDefaults(webServer)
        : webServer,
  });
}
