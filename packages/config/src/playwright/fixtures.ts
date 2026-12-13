import { test as base, expect } from '@playwright/test';
import { createAxe, type AxeFixture } from './axe';
import { BLOCKED_REQUEST, DEV_NOISE, isAllowedConsole } from './errors';
import { blockExternal } from './network';

export interface Fixtures {
  /** Auto: aborts non-local requests; `blocked` lists them. */
  network: { blocked: string[] };
  /** Auto: fails the test on console errors and page errors not in `allowConsole`. */
  errors: string[];
  /** Console patterns that do not fail a test. Default: `DEV_NOISE`. */
  allowConsole: RegExp[];
  axe: AxeFixture;
}

export const test = base.extend<Fixtures>({
  network: [
    async ({ context }, use) => {
      const blocked = await blockExternal(context);
      await use({ blocked });
    },
    { auto: true },
  ],
  allowConsole: [DEV_NOISE, { option: true }],
  errors: [
    async ({ page, allowConsole }, use) => {
      const seen: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') seen.push(msg.text());
      });
      page.on('pageerror', (err) => seen.push(err.message));
      await use(seen);
      const unexpected = seen.filter(
        (text) => !isAllowedConsole(text, [BLOCKED_REQUEST, ...allowConsole]),
      );
      expect(unexpected, `unexpected console errors:\n${unexpected.join('\n')}`).toEqual([]);
    },
    { auto: true },
  ],
  axe: async ({ page }, use) => {
    await use(createAxe(page));
  },
});

export { expect };
