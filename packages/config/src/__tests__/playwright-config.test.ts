import { afterEach, describe, expect, it, vi } from 'vitest';
import { VIEWPORTS } from '../viewports';

async function load() {
  vi.resetModules();
  return import('../playwright/factory');
}
const server = { command: 'pnpm dev', url: 'http://localhost:4321' };

afterEach(() => vi.unstubAllEnvs());

describe('createPlaywrightConfig', () => {
  it('sets baseURL from the port and the base laptop viewport', async () => {
    const { createPlaywrightConfig } = await load();
    const c = createPlaywrightConfig({ port: 4321, webServer: server });
    expect(c.use?.baseURL).toBe('http://localhost:4321');
    expect(c.use?.viewport).toEqual({
      width: VIEWPORTS.laptop.width,
      height: VIEWPORTS.laptop.height,
    });
    expect(c.testDir).toBe('./e2e');
    expect(c.timeout).toBe(180_000);
  });
  it('runs Chromium only', async () => {
    const { createPlaywrightConfig } = await load();
    const c = createPlaywrightConfig({ port: 1, webServer: server });
    expect(c.projects?.map((p) => p.name)).toEqual(['chromium']);
  });
  it('skips @slow tests unless E2E_FULL=1', async () => {
    vi.stubEnv('E2E_FULL', '');
    let { createPlaywrightConfig } = await load();
    expect(createPlaywrightConfig({ port: 1, webServer: server }).grepInvert).toEqual(/@slow/);
    vi.stubEnv('E2E_FULL', '1');
    ({ createPlaywrightConfig } = await load());
    expect(createPlaywrightConfig({ port: 1, webServer: server }).grepInvert).toBeUndefined();
  });
  it('defaults reuseExistingServer to false and keeps an override', async () => {
    const { createPlaywrightConfig } = await load();
    const c = createPlaywrightConfig({ port: 1, webServer: server });
    expect(c.webServer).toMatchObject({ reuseExistingServer: false });
    const d = createPlaywrightConfig({
      port: 1,
      webServer: { ...server, reuseExistingServer: true },
    });
    expect(d.webServer).toMatchObject({ reuseExistingServer: true });
  });
  it('applies the CI settings', async () => {
    vi.stubEnv('CI', '1');
    const { createPlaywrightConfig } = await load();
    const c = createPlaywrightConfig({ port: 1, webServer: server });
    expect([c.forbidOnly, c.retries, c.workers]).toEqual([true, 2, 1]);
  });
});
