import type { BrowserContext, Page, Route } from '@playwright/test';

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

/** Routes every request, WebSocket and popup of the context: aborts non-local ones with `blockedbyclient` and returns the blocked URLs. */
export async function blockExternal(context: BrowserContext): Promise<string[]> {
  const blocked: string[] = [];
  await context.routeWebSocket(
    (url) => !isLocalUrl(url.href),
    (ws) => {
      blocked.push(ws.url());
      void ws.close({ code: 1008, reason: 'blocked by the network fixture' });
    },
  );
  await context.route('**/*', (route) => {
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

/** A failed response a test expects: a URL pattern and, when given, its exact status (0 = the request itself failed). */
export interface ExpectedFailure {
  url: RegExp;
  status?: number;
}

export interface SeenFailure {
  url: string;
  status: number;
}

/** The `seen` failures that match no entry of `expected`. */
export function unexpectedFailures(
  seen: SeenFailure[],
  expected: ExpectedFailure[],
): SeenFailure[] {
  return seen.filter(
    (failure) =>
      !expected.some(
        (e) => e.url.test(failure.url) && (e.status === undefined || e.status === failure.status),
      ),
  );
}

/**
 * Value for `test.use({ expectedFailures: expectFailures(...) })`. The tuple is
 * spelled out for the same reason as in `allowConsole`.
 */
export function expectFailures(...failures: ExpectedFailure[]): ExpectedFailure[] {
  return [failures, { option: true }] as unknown as ExpectedFailure[];
}
