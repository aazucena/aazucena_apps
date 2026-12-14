import { afterEach, describe, expect, it, vi } from 'vitest';
import { VIEWPORTS } from '../viewports';

async function load() {
  vi.resetModules();
  return import('../playwright/factory');
}
const server = { command: 'pnpm dev', url: 'http://localhost:4321' };

afterEach(() => vi.unstubAllEnvs());

describe('createPlaywrightConfig', () => {
  it('sets baseURL from the port and the base settings', async () => {
    const { createPlaywrightConfig } = await load();
    const c = createPlaywrightConfig({ port: 4321, webServer: server });
    expect(c.use?.baseURL).toBe('http://localhost:4321');
    expect(c.testDir).toBe('./e2e');
    expect(c.timeout).not.toBe(180_000);
    expect(c.use?.serviceWorkers).toBe('block');
  });
  it('runs Chromium only', async () => {
    const { createPlaywrightConfig } = await load();
    const c = createPlaywrightConfig({ port: 1, webServer: server });
    expect(c.projects?.map((p) => p.name)).toEqual(['chromium']);
    expect(c.projects?.[0]?.use?.viewport).toEqual({
      width: VIEWPORTS.laptop.width,
      height: VIEWPORTS.laptop.height,
    });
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
  it('gives every web server a 180 s start timeout unless set', async () => {
    const { createPlaywrightConfig } = await load();
    const c = createPlaywrightConfig({ port: 1, webServer: [server, { ...server, timeout: 5 }] });
    expect(c.webServer).toMatchObject([{ timeout: 180_000 }, { timeout: 5 }]);
  });
  it('applies the CI settings', async () => {
    vi.stubEnv('CI', '1');
    const { createPlaywrightConfig } = await load();
    const c = createPlaywrightConfig({ port: 1, webServer: server });
    expect([c.forbidOnly, c.retries, c.workers]).toEqual([true, 2, 1]);
  });
  it('lets E2E_WORKERS override the worker count, locally and in CI', async () => {
    vi.stubEnv('CI', '');
    vi.stubEnv('E2E_WORKERS', '');
    let { createPlaywrightConfig } = await load();
    expect(createPlaywrightConfig({ port: 1, webServer: server }).workers).toBe(2);
    vi.stubEnv('E2E_WORKERS', '1');
    ({ createPlaywrightConfig } = await load());
    expect(createPlaywrightConfig({ port: 1, webServer: server }).workers).toBe(1);
    vi.stubEnv('CI', '1');
    vi.stubEnv('E2E_WORKERS', '3');
    ({ createPlaywrightConfig } = await load());
    expect(createPlaywrightConfig({ port: 1, webServer: server }).workers).toBe(3);
  });
});
