import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const read = (file: string): string => readFileSync(join(repoRoot, file), 'utf8');

const TURBO_SCRIPTS = ['build', 'test', 'type-check', 'lint', 'e2e'];

/** Every workspace `package.json` (repo-relative) plus the root one. */
function workspacePackages(): { dir: string; name: string; scripts: Record<string, string> }[] {
  const dirs = ['.'];
  for (const parent of ['apps', 'packages', 'services']) {
    for (const entry of readdirSync(join(repoRoot, parent), { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(join(repoRoot, parent, entry.name, 'package.json'))) {
        dirs.push(`${parent}/${entry.name}`);
      }
    }
  }
  return dirs.map((dir) => {
    const pkg = JSON.parse(read(join(dir, 'package.json'))) as {
      name?: string;
      scripts?: Record<string, string>;
    };
    return { dir, name: pkg.name ?? dir, scripts: pkg.scripts ?? {} };
  });
}

describe('bundler config', () => {
  it('the portfolio builds with the Vercel adapter', () => {
    const config = read('apps/portfolio/astro.config.mjs');
    expect(config).toMatch(/import\s+vercel\s+from\s+["']@astrojs\/vercel["']/);
    expect(config).toMatch(/adapter:\s*vercel\(/);
  });

  it('every script turbo runs has a task', () => {
    const tasks = Object.keys((JSON.parse(read('turbo.json')) as { tasks: object }).tasks);
    const missing: string[] = [];
    for (const pkg of workspacePackages()) {
      for (const script of TURBO_SCRIPTS) {
        if (!(script in pkg.scripts)) continue;
        // A generic key covers every package; `pkg#task` covers that package only.
        if (!tasks.includes(script) && !tasks.includes(`${pkg.name}#${script}`)) {
          missing.push(`${pkg.dir}: ${script}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('.npmrc keeps the Vercel hoisting', () => {
    const lines = read('.npmrc')
      .split('\n')
      .map((l) => l.trim());
    expect(lines).toContain('shamefully-hoist=true');
    expect(lines).toContain('public-hoist-pattern[]=*babel*');
  });
});
