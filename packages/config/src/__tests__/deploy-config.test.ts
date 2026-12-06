import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { securityHeaders } from '../../../../apps/analytics/src/lib/security-headers';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (file: string): string => readFileSync(join(repoRoot, file), 'utf8');

interface VercelConfig {
  git?: { deploymentEnabled?: Record<string, boolean> };
  rewrites?: { source: string; destination: string }[];
  headers?: { source: string; headers: { key: string; value: string }[] }[];
}
const readVercel = (app: string): VercelConfig =>
  JSON.parse(read(`apps/${app}/vercel.json`)) as VercelConfig;

const VERCEL_APPS = ['portfolio', 'analytics', 'storybook'];

/** Every header a vercel.json sends for all paths (`/(.*)`), by key. */
function catchAllHeaders(config: VercelConfig): Record<string, string> {
  return Object.fromEntries(
    (config.headers ?? [])
      .filter((rule) => rule.source === '/(.*)')
      .flatMap((rule) => rule.headers.map((h) => [h.key, h.value] as const)),
  );
}

/** The headers each app sends for all paths. Analytics comes from its own plain module. */
function headersOf(app: string): Record<string, string> {
  if (app === 'analytics') {
    return Object.fromEntries(securityHeaders().map((h) => [h.key, h.value]));
  }
  return catchAllHeaders(readVercel(app));
}

/** Base images of a Dockerfile's FROM lines that are not earlier build stages. */
function baseImages(dockerfile: string): { image: string; tag: string | null }[] {
  const args = new Map<string, string>();
  const stages = new Set<string>();
  const out: { image: string; tag: string | null }[] = [];
  for (const line of dockerfile.split('\n')) {
    const arg = /^\s*ARG\s+(\w+)=(\S+)/.exec(line);
    if (arg) args.set(arg[1]!, arg[2]!);
    const from = /^\s*FROM\s+(?:--\S+\s+)*(\S+)(?:\s+AS\s+(\S+))?/i.exec(line);
    if (!from) continue;
    // An ARG default that pins a version counts as pinned: substitute it.
    const ref = from[1]!.replace(/\$\{?(\w+)\}?/g, (_m, name: string) => args.get(name) ?? '');
    if (!stages.has(ref.toLowerCase())) {
      if (ref.includes('@sha256:')) out.push({ image: ref, tag: 'sha256' });
      else {
        const last = ref.split('/').pop()!;
        out.push({ image: ref, tag: last.includes(':') ? last.split(':')[1]! : null });
      }
    }
    if (from[2]) stages.add(from[2].toLowerCase());
  }
  return out;
}

const DOCKERFILES = [
  'apps/cms/Dockerfile',
  'apps/cms/Dockerfile.prod',
  'services/clickhouse/Dockerfile',
  'services/intel-bridge/Dockerfile',
  'services/intel-engine/Dockerfile',
  'services/websocket/Dockerfile',
];

describe('deploy config', () => {
  it('previews stay off for the release and Renovate branches', () => {
    for (const app of VERCEL_APPS) {
      expect(readVercel(app).git?.deploymentEnabled, app).toMatchObject({
        'phase-5/next-release': false,
        'renovate/*': false,
      });
    }
  });

  it('each Storybook version has a rewrite', () => {
    const versions = JSON.parse(read('apps/storybook/public/root/versions.json')) as string[];
    const rewrites = readVercel('storybook').rewrites ?? [];
    versions.forEach((version, index) => {
      const rewrite = rewrites.find((r) => r.source === `/storybooks/${version}/:path*`);
      expect(rewrite, `rewrite for ${version}`).toBeDefined();
      if (index === 0) expect(rewrite!.destination).toBe('/:path*');
      else expect(rewrite!.destination).toMatch(/^https:\/\//);
    });
  });

  it('every app sends the safe header set', () => {
    for (const app of VERCEL_APPS) {
      const sent = headersOf(app);
      expect(sent['X-Content-Type-Options'], app).toBe('nosniff');
      expect(sent['Referrer-Policy'], app).toBe('strict-origin-when-cross-origin');
      // No `preload`: preloading a domain is hard to undo.
      expect(sent['Strict-Transport-Security'], app).toBe('max-age=63072000; includeSubDomains');
      // Storybook frames its own iframe.html, so it and the portfolio allow the same origin.
      expect(sent['X-Frame-Options'], app).toBe(app === 'analytics' ? 'DENY' : 'SAMEORIGIN');
    }
  });

  it('each app ships a report-only CSP with matching frame-ancestors', () => {
    for (const app of VERCEL_APPS) {
      const sent = headersOf(app);
      const csp = sent['Content-Security-Policy-Report-Only'];
      expect(csp, `${app} CSP`).toBeDefined();
      expect(csp, app).toMatch(/^default-src 'self'/);
      const ancestors = /(?:^|; )frame-ancestors ([^;]+)/.exec(csp!)?.[1];
      expect(ancestors, `${app} frame-ancestors`).toBe(
        sent['X-Frame-Options'] === 'DENY' ? "'none'" : "'self'",
      );
    }
  });

  it('the portfolio CSP reports to its own same-origin endpoint', () => {
    const csp = headersOf('portfolio')['Content-Security-Policy-Report-Only']!;
    expect(csp).toMatch(/(?:^|; )report-uri \/api\/csp-report(?:;|$)/);
    expect(existsSync(join(repoRoot, 'apps/portfolio/src/pages/api/csp-report.ts'))).toBe(true);
  });

  it('no app enforces a CSP yet', () => {
    // Pins the report-only stage on purpose. Enforcing the CSP later is a deliberate change here.
    for (const app of VERCEL_APPS) {
      expect(Object.keys(headersOf(app)), app).not.toContain('Content-Security-Policy');
    }
  });

  it('pins the cms Railway build to the Dockerfile Railway runs', () => {
    // Railway's service root directory is apps/cms, so dockerfilePath is relative to it.
    const railway = JSON.parse(read('apps/cms/railway.json')) as {
      build?: { builder?: string; buildCommand?: string; dockerfilePath?: string };
      deploy?: { startCommand?: string; healthcheckPath?: string };
    };
    expect(railway.build?.builder).toBe('DOCKERFILE');
    expect(railway.build?.dockerfilePath).toBe('Dockerfile');
    expect(existsSync(join(repoRoot, 'apps/cms', railway.build?.dockerfilePath ?? ''))).toBe(true);
    expect(
      railway.build?.buildCommand,
      'the Dockerfile builder has no buildCommand',
    ).toBeUndefined();
    expect(railway.deploy?.startCommand).toBe('pnpm start');
    expect(railway.deploy?.healthcheckPath).toBe('/_health');
  });

  it('every Dockerfile pins its base images', () => {
    expect(existsSync(join(repoRoot, 'apps/cms/Dockerfile'))).toBe(true);
    for (const file of DOCKERFILES) {
      const images = baseImages(read(file));
      expect(images.length, `${file} has a FROM`).toBeGreaterThan(0);
      for (const { image, tag } of images) {
        expect(tag, `${file}: ${image} needs a tag`).not.toBeNull();
        expect(tag, `${file}: ${image} must not be latest`).not.toBe('latest');
      }
    }
  });

  it('ClickHouse uses one image tag', () => {
    const dockerTag = /^FROM\s+(clickhouse\/clickhouse-server:\S+)/m.exec(
      read('services/clickhouse/Dockerfile'),
    )?.[1];
    const composeTag = /image:\s*(clickhouse\/clickhouse-server:\S+)/.exec(
      read('services/clickhouse/compose.yml'),
    )?.[1];
    expect(dockerTag).toBeDefined();
    expect(dockerTag).toBe(composeTag);
  });

  it('the websocket image runs as a non-root user', () => {
    expect(read('services/websocket/Dockerfile')).toMatch(/^USER node\s*$/m);
  });

  it('the Dockerfile parser skips build stages and resolves ARG tags', () => {
    const text =
      'ARG V=22-alpine\nFROM --platform=linux/amd64 node:${V} AS a\nFROM a\nFROM x@sha256:ab\nFROM x AS Builder\nFROM builder';
    expect(baseImages(text)).toEqual([
      { image: 'node:22-alpine', tag: '22-alpine' },
      { image: 'x@sha256:ab', tag: 'sha256' },
      { image: 'x', tag: null },
    ]);
  });
});
