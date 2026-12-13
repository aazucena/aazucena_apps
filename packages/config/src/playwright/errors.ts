/** Console lines the dev servers print on every page: Vite HMR and the React DevTools hint. */
export const DEV_NOISE: RegExp[] = [
  /^\[vite\] connecting\.\.\.$/,
  /^\[vite\] connected\.$/,
  /Download the React DevTools/i,
];

/** True when `text` matches any pattern in `allow`. */
export function isAllowedConsole(text: string, allow: RegExp[]): boolean {
  return allow.some((pattern) => pattern.test(text));
}

/** Console line Chromium prints for a request the network fixture aborted; `network.blocked` records it. */
export const BLOCKED_REQUEST = /net::ERR_BLOCKED_BY_CLIENT/;

/**
 * Value for `test.use({ allowConsole: allowConsole(/^reason-specific message$/) })`:
 * `DEV_NOISE` plus `patterns`. A bare array of RegExps would not work there:
 * Playwright reads an array whose second item is an object as a `[value, options]`
 * fixture tuple, so the tuple is spelled out (and typed as the plain array the
 * `allowConsole` option declares).
 */
export function allowConsole(...patterns: RegExp[]): RegExp[] {
  return [[...DEV_NOISE, ...patterns], { option: true }] as unknown as RegExp[];
}

/**
 * Console line Chromium prints for an HTTP error response. It carries no URL, so
 * the `failures` fixture checks those responses by URL and this line is not
 * checked again.
 */
export const HTTP_ERROR_RESPONSE =
  /^Failed to load resource: the server responded with a status of \d+ /;
