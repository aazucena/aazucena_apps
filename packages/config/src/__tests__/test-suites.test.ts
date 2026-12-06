import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { listTestFiles } from '../test-layout';
import { unmatchedTestFiles, workspacesWithTests } from '../test-suites';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

/** Workspace-relative path of a repo-relative test file. */
const inWorkspace = (workspace: string, file: string): string => file.slice(workspace.length + 1);

describe('test suites', () => {
  it('every workspace that owns a test file has a test script', () => {
    const missing = workspacesWithTests(repoRoot).filter((workspace) => {
      const pkg = JSON.parse(readFileSync(join(repoRoot, workspace, 'package.json'), 'utf8')) as {
        scripts?: Record<string, string>;
      };
      return pkg.scripts?.test === undefined;
    });
    expect(missing).toEqual([]);
  });

  it("every test file is matched by its workspace's Vitest include", async () => {
    const files = listTestFiles(repoRoot);
    const unmatched: string[] = [];
    for (const workspace of workspacesWithTests(repoRoot)) {
      // Storybook's tests are browser tests run by its own config.
      if (workspace === 'apps/storybook') continue;
      const own = files
        .filter((file) => file.startsWith(`${workspace}/`))
        .map((file) => inWorkspace(workspace, file));
      for (const file of await unmatchedTestFiles(join(repoRoot, workspace), own)) {
        unmatched.push(`${workspace}/${file}`);
      }
    }
    expect(unmatched).toEqual([]);
  });

  it('turbo.json has a test task that depends on nothing and caches with no outputs', () => {
    const turbo = JSON.parse(readFileSync(join(repoRoot, 'turbo.json'), 'utf8')) as {
      tasks: Record<string, { dependsOn?: string[]; outputs?: string[]; cache?: boolean }>;
    };
    const task = turbo.tasks.test;
    expect(task).toBeDefined();
    expect(task?.dependsOn).toEqual([]);
    expect(task?.outputs).toEqual([]);
    expect(task?.cache).not.toBe(false);
  });

  it('the suites that read outside their package are never cached', () => {
    const turbo = JSON.parse(readFileSync(join(repoRoot, 'turbo.json'), 'utf8')) as {
      tasks: Record<string, { dependsOn?: string[]; outputs?: string[]; cache?: boolean }>;
    };
    for (const name of ['@aazucena/config#test', '@aazucena/design-system#test']) {
      expect(turbo.tasks[name], name).toEqual({ dependsOn: [], outputs: [], cache: false });
    }
  });

  it('unmatchedTestFiles reports a .test.tsx the include misses', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'test-suites-'));
    try {
      mkdirSync(join(dir, 'src/__tests__'), { recursive: true });
      writeFileSync(
        join(dir, 'vitest.config.mjs'),
        "export default { test: { include: ['src/**/*.test.ts'] } };\n",
      );
      const files = ['src/__tests__/a.test.ts', 'src/__tests__/b.test.tsx'];
      expect(await unmatchedTestFiles(dir, files)).toEqual(['src/__tests__/b.test.tsx']);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
