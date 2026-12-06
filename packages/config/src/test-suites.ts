import { existsSync } from 'node:fs';
import { join, matchesGlob } from 'node:path';
import { pathToFileURL } from 'node:url';
import { listTestFiles } from './test-layout';

const CONFIG_NAMES = [
  'vitest.config.ts',
  'vitest.config.mts',
  'vitest.config.js',
  'vitest.config.mjs',
];

/** The workspace dir that owns a repo-relative test file: `<root>/<name>`. */
function workspaceOf(file: string): string {
  return file.split('/').slice(0, 2).join('/');
}

/** Repo-relative workspace dirs that own at least one unit test file. */
export function workspacesWithTests(repoRoot: string): string[] {
  return [...new Set(listTestFiles(repoRoot).map(workspaceOf))].sort();
}

interface VitestConfigShape {
  test?: { include?: string[]; typecheck?: { include?: string[] } };
}

async function loadVitestConfig(workspaceDir: string): Promise<VitestConfigShape> {
  const name = CONFIG_NAMES.find((candidate) => existsSync(join(workspaceDir, candidate)));
  if (name === undefined) throw new Error(`no Vitest config in ${workspaceDir}`);
  const mod = (await import(pathToFileURL(join(workspaceDir, name)).href)) as {
    default: VitestConfigShape | (() => VitestConfigShape);
  };
  return typeof mod.default === 'function' ? mod.default() : mod.default;
}

/**
 * Of `files` (paths relative to `workspaceDir`), the ones the workspace's Vitest
 * `include` does not match (`typecheck.include` for `*.test-d.ts`). Reads the
 * config module; does not run Vitest.
 */
export async function unmatchedTestFiles(workspaceDir: string, files: string[]): Promise<string[]> {
  const { test } = await loadVitestConfig(workspaceDir);
  const include = test?.include ?? [];
  const typeInclude = test?.typecheck?.include ?? [];
  return files.filter((file) => {
    const globs = file.endsWith('.test-d.ts') ? typeInclude : include;
    return !globs.some((glob) => matchesGlob(file, glob));
  });
}
