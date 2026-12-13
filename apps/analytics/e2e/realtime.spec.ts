import type { Page } from '@playwright/test';
import { mockJson } from '@aazucena/config/playwright';
import { WS_BASE_URL, WS_INTERNAL_SECRET } from './support/env';
import { loggedInFailures, loggedOutFailures } from './support/failures';
import { expect, test } from './support/test';

const LIVE = 'OK LIVE';
const RECONNECTING = '◆ RECONNECTING';
const OFFLINE = '▲ OFFLINE';

const badge = (page: Page, label: string) => page.getByText(label, { exact: true });

/**
 * Cuts the dashboard off from the websocket service. Socket.IO opens HTTP long
 * polling first and upgrades to a WebSocket after, so both are blocked. The
 * polling request is aborted as `blockedbyclient`, the line the shared network
 * fixture already allows in the console.
 */
async function blockRealtime(page: Page) {
  await page.route('**/socket.io/**', (route) => route.abort('blockedbyclient'));
  await page.routeWebSocket(/\/socket\.io\//, (ws) => {
    void ws.close({ code: 1006, reason: 'blocked by the test' });
  });
}

async function unblockRealtime(page: Page) {
  await page.unroute('**/socket.io/**');
  await page.unrouteAll({ behavior: 'ignoreErrors' });
}

/** Records, from the first paint on, whether the badge ever read OK LIVE. */
async function watchForLive(page: Page) {
  await page.addInitScript((label) => {
    const w = window as unknown as { __sawLive: boolean };
    w.__sawLive = false;
    new MutationObserver(() => {
      if (document.body?.textContent?.includes(label)) w.__sawLive = true;
    }).observe(document, { subtree: true, childList: true, characterData: true });
  }, LIVE);
  return () => page.evaluate(() => (window as unknown as { __sawLive: boolean }).__sawLive);
}

// Each group lists the failed responses its tests expect, by URL (see
// support/failures.ts); any other 4xx/5xx fails the test.
test.describe('realtime badge', () => {
  test.describe('logged out', () => {
    test.use({ expectedFailures: loggedOutFailures });

    test('logged out, the badge goes OFFLINE', async ({ page }) => {
      const sawLive = await watchForLive(page);
      await page.goto('/');
      await expect(badge(page, OFFLINE)).toBeVisible({ timeout: 10_000 });
      expect(await sawLive()).toBe(false);
    });
  });

  test.describe('logged in', () => {
    test.use({ expectedFailures: loggedInFailures });

    test('logged in, the badge goes OK LIVE', async ({ page, auth }) => {
      await auth.login(page);
      await page.goto('/');
      await expect(badge(page, LIVE)).toBeVisible({ timeout: 15_000 });
    });

    test('an emitted event reaches the dashboard', async ({ page, auth, request }) => {
      await auth.login(page);
      // An empty history, so the feed renders and nothing but the event fills it
      // (ClickHouse is unreachable, which would leave the panel in its fault state).
      await mockJson(page, '**/api/stats/logs*', { data: [] });
      await page.goto('/');
      await expect(badge(page, LIVE)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText('NO_EVENTS_IN_BUFFER')).toBeVisible();

      const url = `/e2e-live-${Date.now()}`;
      // The shape /api/ingest broadcasts: its enriched fields spread first, then
      // type, event and data. It sends no id and a `YYYY-MM-DD HH:MM:SS` timestamp.
      const event = {
        timestamp: new Date().toISOString().slice(0, 19).replace('T', ' '),
        sessionId: 's_e2e',
        url,
        type: 'telemetry_event',
        event: 'Page View',
        data: {},
      };
      // The client subscribes just after it connects, so an event sent in that
      // gap is lost; send again until the feed shows it.
      await expect(async () => {
        const response = await request.post(`${WS_BASE_URL}/emit`, {
          headers: { 'x-internal-secret': WS_INTERNAL_SECRET },
          data: event,
        });
        expect(response.status()).toBe(200);
        await expect(page.getByText(url, { exact: true })).toBeVisible({ timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
    });

    test('logged in with a dead websocket, it reconnects', async ({ page, auth }) => {
      const sawLive = await watchForLive(page);
      await auth.login(page);
      await blockRealtime(page);
      await page.goto('/');
      await expect(badge(page, RECONNECTING)).toBeVisible({ timeout: 15_000 });
      // Retries back off from 1 s toward 30 s; watch through the brief's 15 s.
      await page.waitForTimeout(15_000);
      expect(await sawLive()).toBe(false);
    });

    test(
      'the badge recovers when the server comes back',
      { tag: '@slow' },
      async ({ page, auth }) => {
        await auth.login(page);
        await blockRealtime(page);
        await page.goto('/');
        await expect(badge(page, RECONNECTING)).toBeVisible({ timeout: 15_000 });
        await unblockRealtime(page);
        // Retries back off from 1 s toward 30 s, so allow several rounds.
        await expect(badge(page, LIVE)).toBeVisible({ timeout: 60_000 });
      },
    );
  });
});
