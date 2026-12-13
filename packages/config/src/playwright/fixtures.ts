import { test as base, expect } from '@playwright/test';
import { createAxe, type AxeFixture } from './axe';
import { BLOCKED_REQUEST, DEV_NOISE, HTTP_ERROR_RESPONSE, isAllowedConsole } from './errors';
import {
  blockExternal,
  unexpectedFailures,
  type ExpectedFailure,
  type SeenFailure,
} from './network';

export interface Fixtures {
  /** Auto: aborts non-local requests; `blocked` lists them. */
  network: { blocked: string[] };
  /** Auto: fails the test on console errors and page errors not in `allowConsole`. */
  errors: string[];
  /** Console patterns that do not fail a test. Default: `DEV_NOISE`. */
  allowConsole: RegExp[];
  axe: AxeFixture;
  /** Responses with status >= 400 (and failed requests) the test expects, by URL. Default: none. */
  expectedFailures: ExpectedFailure[];
  /** Auto: fails the test on a failed response that `expectedFailures` does not list. */
  failures: SeenFailure[];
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
        (text) => !isAllowedConsole(text, [BLOCKED_REQUEST, HTTP_ERROR_RESPONSE, ...allowConsole]),
      );
      expect(unexpected, `unexpected console errors:\n${unexpected.join('\n')}`).toEqual([]);
    },
    { auto: true },
  ],
  expectedFailures: [[], { option: true }],
  failures: [
    async ({ page, expectedFailures }, use) => {
      const seen: SeenFailure[] = [];
      page.on('response', (response) => {
        if (response.status() >= 400) seen.push({ url: response.url(), status: response.status() });
      });
      page.on('requestfailed', (request) => {
        const reason = request.failure()?.errorText ?? '';
        // A navigation cancels its own fetches; the network fixture's blocks are recorded in `network`.
        if (/ERR_ABORTED|ERR_BLOCKED_BY_CLIENT/.test(reason)) return;
        seen.push({ url: request.url(), status: 0 });
      });
      await use(seen);
      const unexpected = unexpectedFailures(seen, expectedFailures);
      expect(
        unexpected,
        `unexpected failed responses:\n${unexpected.map((f) => `${f.status} ${f.url}`).join('\n')}`,
      ).toEqual([]);
    },
    { auto: true },
  ],
  axe: async ({ page }, use) => {
    await use(createAxe(page));
  },
});

export { expect };
