import type { Page, Route } from '@playwright/test';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True for loopback hosts and for URLs that make no network request. */
export function isLocalUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (['data:', 'blob:', 'about:'].includes(parsed.protocol)) return true;
  return LOCAL_HOSTS.has(parsed.hostname);
}

/** Routes every request: aborts non-local ones with `blockedbyclient` and returns the blocked URLs. */
export async function blockExternal(page: Page): Promise<string[]> {
  const blocked: string[] = [];
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (isLocalUrl(url)) return route.fallback();
    blocked.push(url);
    return route.abort('blockedbyclient');
  });
  return blocked;
}

export type RouteHandler = (route: Route) => Promise<void> | void;

/** Registers a handler for requests matching `pattern`; it runs before the external block. */
export async function mockRoute(
  page: Page,
  pattern: string | RegExp,
  handler: RouteHandler,
): Promise<void> {
  await page.route(pattern, handler);
}

/** Answers requests matching `pattern` with a JSON body. */
export async function mockJson(
  page: Page,
  pattern: string | RegExp,
  body: unknown,
  status = 200,
): Promise<void> {
  await mockRoute(page, pattern, (route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }),
  );
}
