import { test, expect } from '../fixtures';
import { expectFailures } from '../network';

test('network fixture aborts external hosts', async ({ page, network }) => {
  await page.setContent('<img src="https://example.com/x.png" alt="x">');
  await expect.poll(() => network.blocked).toContain('https://example.com/x.png');
});

test('errors fixture fails on an unlisted console error', async ({ page }) => {
  test.fail();
  await page.setContent('<p>hi</p>');
  await page.evaluate(() => console.error('boom'));
});

test('errors fixture lets an allowed console error through', async ({ page, allowConsole }) => {
  expect(allowConsole.length).toBeGreaterThan(0);
  await page.setContent('<p>hi</p>');
  await page.evaluate(() => console.error('[vite] connected.'));
});

test('network fixture blocks an external request from a popup', async ({
  page,
  context,
  network,
}) => {
  await context.route('http://localhost/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<img src="https://example.org/popup.png" alt="x">',
    }),
  );
  await page.goto('http://localhost/opener');
  const popupPromise = page.waitForEvent('popup');
  await page.evaluate(() => window.open('/popup'));
  await popupPromise;
  await expect.poll(() => network.blocked).toContain('https://example.org/popup.png');
});

test('network fixture stops an external WebSocket', async ({ page, network }) => {
  await page.setContent('<p>x</p>');
  const opened = await page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const ws = new WebSocket('wss://example.com/socket');
        ws.onopen = () => resolve(true);
        ws.onerror = () => resolve(false);
        ws.onclose = () => resolve(false);
      }),
  );
  expect(opened).toBe(false);
  expect(network.blocked.some((u) => u.startsWith('wss://example.com'))).toBe(true);
});

test('axe fixture fails on a serious violation', async ({ page, axe }) => {
  await page.setContent('<main><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></main>');
  await expect(axe.check()).rejects.toThrow(/image-alt \((critical|serious)\): img/);
});

test('axe fixture passes a clean page', async ({ page, axe }) => {
  await page.setContent(
    '<!doctype html><html lang="en"><title>t</title><main><h1>Hello</h1></main></html>',
  );
  await axe.check();
});

test('axe fixture ignores a moderate violation', async ({ page, axe }) => {
  // region (moderate): content outside any landmark
  await page.setContent('<!doctype html><html lang="en"><title>t</title><h1>Hello</h1></html>');
  await axe.check();
});

async function fetchMissing(page: import('@playwright/test').Page) {
  await page
    .context()
    .route('http://localhost:4100/**', (route) =>
      route.request().url().endsWith('/missing')
        ? route.fulfill({ status: 500, body: 'no' })
        : route.fulfill({ contentType: 'text/html', body: '<p>hi</p>' }),
    );
  await page.goto('http://localhost:4100/');
  await page.evaluate(() => fetch('/missing'));
}

test('failures fixture fails on an unlisted failed response', async ({ page }) => {
  test.fail();
  await fetchMissing(page);
});

test.describe('with the failure listed', () => {
  test.use({ expectedFailures: expectFailures({ url: /\/missing$/, status: 500 }) });
  test('failures fixture lets a listed failed response through', async ({ page, failures }) => {
    await fetchMissing(page);
    expect(failures).toHaveLength(1);
  });
});
