import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { findMisplacedTests } from '../test-layout';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const roots: string[] = [];

function makeTree(files: string[]): string {
  const root = mkdtempSync(join(tmpdir(), 'test-layout-'));
  roots.push(root);
  for (const file of files) {
    const full = join(root, file);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, '');
  }
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('findMisplacedTests', () => {
  it('flags a test outside __tests__', () => {
    const root = makeTree([
      'packages/utils/src/format.test.ts',
      'apps/portfolio/src/Card.test.tsx',
      'packages/api/src/types.test-d.ts',
    ]);
    expect(findMisplacedTests(root).sort()).toEqual([
      'apps/portfolio/src/Card.test.tsx',
      'packages/api/src/types.test-d.ts',
      'packages/utils/src/format.test.ts',
    ]);
  });

  it('accepts tests inside __tests__', () => {
    const root = makeTree([
      'packages/utils/src/__tests__/format.test.ts',
      'apps/portfolio/src/__tests__/helpers/x.test.tsx',
      'packages/api/src/__tests__/types.test-d.ts',
    ]);
    expect(findMisplacedTests(root)).toEqual([]);
  });

  it('ignores fixtures, stories, e2e, python and shell tests', () => {
    const root = makeTree([
      'packages/ui/node_modules/x/a.test.ts',
      'packages/ui/dist/a.test.ts',
      'services/intel-engine/.venv/lib/a.test.ts',
      'apps/analytics/.next/a.test.ts',
      'apps/portfolio/.astro/a.test.ts',
      'apps/storybook/storybook-static/a.test.ts',
      'apps/portfolio/e2e/home.test.ts',
      'packages/ui/src/button.stories.tsx',
      'services/intel-engine/tests/test_a.py',
      'services/clickhouse/tests/schema.test.sh',
      'services/clickhouse/tests/helper.test.ts',
    ]);
    expect(findMisplacedTests(root)).toEqual([]);
  });

  // Task 5 flips this back to a plain `it` once the moves are done.
  it.fails('the repo has no misplaced unit tests', () => {
    expect(findMisplacedTests(repoRoot)).toEqual([]);
  });
});
