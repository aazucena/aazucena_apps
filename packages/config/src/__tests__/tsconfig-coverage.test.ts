import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isStrict, untypedTestFiles } from '../tsconfig-coverage';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

/** Each workspace and the configs its `type-check` script runs. */
const WORKSPACES: ReadonlyArray<readonly [string, string[]]> = [
  ['apps/analytics', ['tsconfig.json']],
  ['apps/cms', ['tsconfig.json', 'tsconfig.test.json']],
  // `astro check` type-checks the files its tsconfig.json selects.
  ['apps/portfolio', ['tsconfig.json']],
  ['packages/api', ['tsconfig.json']],
  ['packages/config', ['tsconfig.json']],
  ['packages/design-system', ['tsconfig.json']],
  ['packages/forms', ['tsconfig.json']],
  ['packages/hooks', ['tsconfig.json']],
  ['packages/icons', ['tsconfig.json']],
  ['packages/utils', ['tsconfig.json']],
  ['packages/visualizations', ['tsconfig.json']],
  ['services/websocket', ['tsconfig.json', 'tsconfig.test.json']],
];

const paths = (dir: string, configs: string[]): [string, string[]] => [
  join(repoRoot, dir),
  configs.map((config) => join(repoRoot, dir, config)),
];

describe('test files are type-checked', () => {
  it.each(WORKSPACES)('every test file in %s is in a type-checked program', (dir, configs) => {
    expect(untypedTestFiles(...paths(dir, configs))).toEqual([]);
  });
});

describe('tsconfigs are strict', () => {
  const entries = WORKSPACES.flatMap(([dir, configs]) =>
    configs.map((config) => [`${dir}/${config}`, join(repoRoot, dir, config)] as const),
  );
  it.each(entries)('%s is strict', (_name, path) => {
    expect(isStrict(path)).toBe(true);
  });
});
