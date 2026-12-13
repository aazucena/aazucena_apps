import { test, expect } from '../fixtures';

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
  await page.evaluate(() => console.error('[vite] failed to connect'));
});

test('axe fixture fails on a serious violation', async ({ page, axe }) => {
  test.fail();
  await page.setContent('<main><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></main>');
  await axe.check();
});
