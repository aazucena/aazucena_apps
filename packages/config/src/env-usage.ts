import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.astro', '.mjs']);
const SKIPPED_DIRS = new Set(['node_modules', '.next', '.astro', 'dist', '.turbo', '.vercel']);

// import.meta.env.X, process.env.X, process.env['X'], and a bare `env.X` / `env['X']`
// (a parameter named env, as in security-headers.ts). Upper-case names only, which
// is how every variable here is spelled and keeps `env.foo` property reads out.
const ENV_ACCESS =
  /(?:import\.meta\.env|process\.env|\benv)(?:\.([A-Z][A-Z0-9_]*)|\[\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\])/g;
// astro:env's getSecret('X') / getSecret("X")
const GET_SECRET = /\bgetSecret\(\s*['"]([A-Z][A-Z0-9_]*)['"]\s*\)/g;

function isTestFile(path: string): boolean {
  return /(^|\/)__tests__\//.test(path) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(path);
}

function collect(path: string, out: string[]): void {
  const stat = statSync(path);
  if (stat.isDirectory()) {
    for (const entry of readdirSync(path)) {
      if (SKIPPED_DIRS.has(entry)) continue;
      collect(join(path, entry), out);
    }
  } else if (SOURCE_EXTENSIONS.has(extname(path)) && !isTestFile(path.replaceAll('\\', '/'))) {
    out.push(path);
  }
}

/**
 * Names of the environment variables the code reads. `roots` are directories
 * (scanned recursively) or single files, so a caller can pass `src/` together
 * with the app's root config files (`next.config.ts`, `astro.config.mjs`).
 * Test files are skipped. A name built at runtime (`process.env[name]`) is not seen.
 */
export function envVarsRead(roots: string | string[]): Set<string> {
  const files: string[] = [];
  for (const root of Array.isArray(roots) ? roots : [roots]) {
    if (existsSync(root)) collect(root, files);
  }
  const names = new Set<string>();
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(ENV_ACCESS)) names.add((match[1] ?? match[2])!);
    for (const match of text.matchAll(GET_SECRET)) names.add(match[1]!);
  }
  return names;
}

/** Names assigned in an `.env.example`, commented-out assignments (`# NAME=`) included. */
export function envVarsDeclared(envExamplePath: string): Set<string> {
  const names = new Set<string>();
  for (const line of readFileSync(envExamplePath, 'utf8').split('\n')) {
    const match = /^\s*#?\s*([A-Z][A-Z0-9_]*)=/.exec(line);
    if (match) names.add(match[1]!);
  }
  return names;
}

/**
 * Variables the platform or framework sets, so no `.env.example` needs them.
 * `VERCEL_*` is matched by prefix.
 */
export const PLATFORM_ENV_ALLOWLIST: readonly (string | RegExp)[] = [
  'NODE_ENV', // set by the runtime
  /^VERCEL_/, // injected by Vercel
  'CI', // set by CI providers
  'DEV', // Vite/Astro built-in
  'PROD', // Vite/Astro built-in
  'SSR', // Vite/Astro built-in
  'MODE', // Vite/Astro built-in
  'BASE_URL', // Vite/Astro built-in
  'SITE', // Astro built-in
  'PORT', // set by the host platform
];

/** Names the code reads that neither `.env.example` nor the allowlist accounts for. */
export function undeclaredEnvVars(
  read: Set<string>,
  declared: Set<string>,
  extraAllowed: readonly string[] = [],
): string[] {
  return [...read]
    .filter(
      (name) =>
        !declared.has(name) &&
        !extraAllowed.includes(name) &&
        !PLATFORM_ENV_ALLOWLIST.some((rule) =>
          typeof rule === 'string' ? rule === name : rule.test(name),
        ),
    )
    .sort();
}
