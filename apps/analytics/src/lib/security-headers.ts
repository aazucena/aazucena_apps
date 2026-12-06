/**
 * Security headers for the analytics app. A plain module with no `next` import, so the config
 * test in packages/config can load it.
 *
 * The CSP is report-only: browsers log violations and block nothing. Enforce it later, once the
 * reports are clean (see "P2 merge runbook (owner)" in docs/next-release-backlog.md).
 */

export interface SecurityHeader {
  key: string;
  value: string;
}

/** The origin of a URL, or null when the value is missing or not a URL. */
function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Sentry's CSP report endpoint from a public DSN (`https://<key>@<host>/<projectId>`):
 * `https://<host>/api/<projectId>/security/?sentry_key=<key>`. Null when the DSN is missing or
 * malformed, so no broken `report-uri` is ever sent.
 */
export function sentryReportUri(dsn: string | undefined): string | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const projectId = url.pathname.replace(/^\/+|\/+$/g, '');
    if (!url.username || !/^\d+$/.test(projectId)) return null;
    return `https://${url.host}/api/${projectId}/security/?sentry_key=${url.username}`;
  } catch {
    return null;
  }
}

/** The report-only CSP for the analytics app. */
export function contentSecurityPolicy(
  env: Record<string, string | undefined> = process.env,
): string {
  const sentry = originOf(env.NEXT_PUBLIC_SENTRY_DSN);
  const ws = originOf(env.NEXT_PUBLIC_WS_SERVER);
  const connect = [
    "'self'",
    // Sentry ingest (errors, traces, replays) and the DSN's own host
    'https://*.sentry.io',
    ...(sentry ? [sentry] : []),
    // World map data for the traffic page
    'https://cdn.jsdelivr.net',
    // Realtime server: polling over http(s), upgrade over ws(s)
    ...(ws ? [ws, ws.replace(/^http/, 'ws')] : []),
  ];
  const directives = [
    "default-src 'self'",
    // 'unsafe-inline': Next.js inlines its bootstrap and hydration scripts, and there is no nonce yet.
    "script-src 'self' 'unsafe-inline'",
    // 'unsafe-inline': React and Tailwind set inline styles at runtime.
    "style-src 'self' 'unsafe-inline'",
    // Fonts come from next/font, self-hosted.
    "font-src 'self' data:",
    "img-src 'self' data: blob:",
    `connect-src ${connect.join(' ')}`,
    // Sentry Replay runs in a blob: worker.
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  const report = sentryReportUri(env.NEXT_PUBLIC_SENTRY_DSN);
  if (report) directives.push(`report-uri ${report}`);
  return directives.join('; ');
}

export function securityHeaders(): SecurityHeader[] {
  return [
    { key: 'X-Content-Type-Options', value: 'nosniff' },
    { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
    { key: 'X-Frame-Options', value: 'DENY' },
    { key: 'Content-Security-Policy-Report-Only', value: contentSecurityPolicy() },
  ];
}
