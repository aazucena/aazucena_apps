import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Folders searched for unit tests. */
export const TEST_ROOTS = ['apps', 'packages', 'services'] as const;

/** Directory names that never hold unit tests. */
export const IGNORED_DIRS = new Set([
  'node_modules',
  'dist',
  '.venv',
  '.next',
  '.astro',
  'storybook-static',
  '.turbo',
  '.vercel',
  '.strapi',
  '.tmp',
]);

const TEST_FILE = /\.(test\.tsx?|test-d\.ts)$/;

/**
 * Paths outside the unit test layout: Playwright specs in `apps/<app>/e2e/`,
 * the shell tests in `services/clickhouse/tests/`, and the ClickHouse data volume. Stories and Python files
 * never match `TEST_FILE`, so they need no entry here.
 */
const IGNORED_PATHS = [
  /^apps\/[^/]+\/e2e(\/|$)/,
  /^services\/clickhouse\/tests(\/|$)/,
  /^services\/clickhouse\/data(\/|$)/,
];

/** True when a repo-relative POSIX path is outside the unit test layout. */
export function isIgnoredPath(relPath: string, isDir: boolean): boolean {
  const name = relPath.slice(relPath.lastIndexOf('/') + 1);
  if (isDir && IGNORED_DIRS.has(name)) return true;
  return IGNORED_PATHS.some((pattern) => pattern.test(relPath));
}

/**
 * Recursively lists files under `root` as repo-relative POSIX paths.
 * `ignore` is called for every entry (directories before their contents);
 * an ignored directory is not entered. Unreadable subdirectories are skipped;
 * an unreadable or missing `root` throws.
 */
export function walkFiles(
  root: string,
  ignore: (relPath: string, isDir: boolean) => boolean,
): string[] {
  const out: string[] = [];
  const visit = (rel: string): void => {
    let entries;
    try {
      entries = readdirSync(rel === '' ? root : join(root, rel), { withFileTypes: true });
    } catch (error) {
      if (rel === '') {
        throw new Error(`walkFiles: cannot read root "${root}": ${(error as Error).message}`);
      }
      return;
    }
    for (const entry of entries) {
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      const isDir = entry.isDirectory();
      if (!isDir && !entry.isFile()) continue;
      if (ignore(childRel, isDir)) continue;
      if (isDir) visit(childRel);
      else out.push(childRel);
    }
  };
  visit('');
  return out;
}

/** Every unit test file under `apps/`, `packages/` and `services/`, minus the ignore list. */
export function listTestFiles(root: string): string[] {
  return walkFiles(root, (relPath, isDir) => {
    const top = relPath.split('/')[0] as string;
    if (!(TEST_ROOTS as readonly string[]).includes(top)) return true;
    if (!isDir && !TEST_FILE.test(relPath)) return true;
    return isIgnoredPath(relPath, isDir);
  }).sort();
}

/** Test files with no `__tests__/` segment in their path. */
export function findMisplacedTests(root: string): string[] {
  return listTestFiles(root).filter((file) => !file.split('/').includes('__tests__'));
}
