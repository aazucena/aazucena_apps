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
