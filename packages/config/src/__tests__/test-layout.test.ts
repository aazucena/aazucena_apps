import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { findMisplacedTests, listTestFiles, walkFiles } from '../test-layout';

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

  it('the walk skips build and tool caches', () => {
    const root = makeTree([
      'apps/cms/.turbo/__tests__/a.test.ts',
      'apps/portfolio/.vercel/__tests__/a.test.ts',
      'apps/cms/.strapi/__tests__/a.test.ts',
      'apps/cms/.tmp/__tests__/a.test.ts',
      'services/clickhouse/data/__tests__/a.test.ts',
      'apps/portfolio/src/data/__tests__/kept.test.ts',
    ]);
    expect(listTestFiles(root)).toEqual(['apps/portfolio/src/data/__tests__/kept.test.ts']);
  });

  it('flags a folder whose name only ends in __tests__', () => {
    const root = makeTree(['packages/x/src/my__tests__/a.test.ts']);
    expect(findMisplacedTests(root)).toEqual(['packages/x/src/my__tests__/a.test.ts']);
  });

  it('does not list support files under __tests__ as tests', () => {
    const root = makeTree(['packages/x/src/__tests__/fixtures/data.ts']);
    expect(listTestFiles(root)).toEqual([]);
  });

  it('finds a real number of tests in the repo', () => {
    expect(listTestFiles(repoRoot).length).toBeGreaterThan(50);
  });

  it('walkFiles throws when the root is missing', () => {
    expect(() => walkFiles(join(tmpdir(), 'no-such-root-xyz'), () => false)).toThrow(
      /cannot read/i,
    );
  });

  it('the repo has no misplaced unit tests', () => {
    expect(findMisplacedTests(repoRoot)).toEqual([]);
  });
});
