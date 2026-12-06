import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

type LintStagedConfig = Record<string, string | string[]>;

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

/** Workspaces (apps/*, packages/*, services/*) whose package.json has a lint script. */
function workspacesWithLint(): string[] {
  const found: string[] = [];
  for (const group of ['apps', 'packages', 'services']) {
    for (const entry of readdirSync(join(repoRoot, group), { withFileTypes: true })) {
      const pkgPath = join(repoRoot, group, entry.name, 'package.json');
      if (!entry.isDirectory() || !existsSync(pkgPath)) continue;
      if (readJson<{ scripts?: Record<string, string> }>(pkgPath).scripts?.lint) {
        found.push(`${group}/${entry.name}`);
      }
    }
  }
  return found;
}

const tasks = (config: LintStagedConfig): string[] => Object.values(config).flat();

describe('lint-staged', () => {
  it('every workspace with a lint script has a lint-staged config that runs its eslint', () => {
    const workspaces = workspacesWithLint();
    expect(workspaces.length).toBeGreaterThan(0);
    const broken = workspaces.filter((workspace) => {
      const path = join(repoRoot, workspace, '.lintstagedrc.json');
      if (!existsSync(path)) return true;
      const config = readJson<LintStagedConfig>(path);
      // The closest config wins and configs do not merge, so it also needs prettier.
      return !tasks(config).includes('eslint --fix') || !tasks(config).includes('prettier --write');
    });
    expect(broken).toEqual([]);
  });

  it('the root lint-staged config does not run eslint with an empty config', () => {
    const pkg = readJson<{ 'lint-staged'?: LintStagedConfig }>(join(repoRoot, 'package.json'));
    const rootTasks = tasks(pkg['lint-staged'] ?? {});
    expect(rootTasks.length).toBeGreaterThan(0);
    expect(rootTasks.filter((task) => task.startsWith('eslint'))).toEqual([]);
    expect(existsSync(join(repoRoot, 'eslint.config.js'))).toBe(false);
  });
});
