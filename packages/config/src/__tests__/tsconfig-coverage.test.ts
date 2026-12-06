import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { workspacesWithTests } from '../test-suites';
import { listTestFiles } from '../test-layout';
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

const testFiles = listTestFiles(repoRoot);

const paths = (dir: string, configs: string[]): [string, string[], string[]] => [
  join(repoRoot, dir),
  configs.map((config) => join(repoRoot, dir, config)),
  testFiles,
];

describe('the coverage table', () => {
  it('every workspace that owns a test file is in the coverage table', () => {
    const listed = new Set(WORKSPACES.map(([dir]) => dir));
    expect(workspacesWithTests(repoRoot).filter((dir) => !listed.has(dir))).toEqual([]);
  });
});

describe('untypedTestFiles on a temp workspace', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('flags a test file outside every config', () => {
    const root = mkdtempSync(join(tmpdir(), 'untyped-'));
    dirs.push(root);
    writeFileSync(join(root, 'pnpm-workspace.yaml'), '');
    mkdirSync(join(root, 'packages/x/src'), { recursive: true });
    mkdirSync(join(root, 'packages/x/test'), { recursive: true });
    writeFileSync(join(root, 'packages/x/src/a.ts'), 'export {}');
    writeFileSync(join(root, 'packages/x/test/x.test.ts'), 'export {}');
    writeFileSync(
      join(root, 'packages/x/tsconfig.json'),
      JSON.stringify({ include: ['src'], compilerOptions: { strict: true } }),
    );
    expect(
      untypedTestFiles(join(root, 'packages/x'), [join(root, 'packages/x/tsconfig.json')]),
    ).toEqual(['packages/x/test/x.test.ts']);
  });
});

describe('test files are type-checked', () => {
  it.each(WORKSPACES)('every test file in %s is in a type-checked program', (dir, configs) => {
    expect(untypedTestFiles(...paths(dir, configs))).toEqual([]);
  });
});

describe('type-check scripts run every listed config', () => {
  const entries = WORKSPACES.flatMap(([dir, configs]) =>
    configs.map((config) => [dir, config] as const),
  );
  it.each(entries)('%s type-check runs %s', (dir, config) => {
    const pkg = JSON.parse(readFileSync(join(repoRoot, dir, 'package.json'), 'utf8')) as {
      scripts?: Record<string, string>;
    };
    const script = pkg.scripts?.['type-check'] ?? '';
    if (config === 'tsconfig.json') {
      expect(script).toMatch(/tsc --noEmit|astro check/);
    } else {
      expect(script).toContain(`tsc -p ${config}`);
    }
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

describe('isStrict on a temp config', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  const write = (options: Record<string, unknown>): string => {
    const dir = mkdtempSync(join(tmpdir(), 'strict-'));
    dirs.push(dir);
    mkdirSync(dir, { recursive: true });
    const file = join(dir, 'tsconfig.json');
    writeFileSync(file, JSON.stringify({ compilerOptions: options }));
    return file;
  };

  it('accepts plain strict and rejects a missing strict', () => {
    expect(isStrict(write({ strict: true }))).toBe(true);
    expect(isStrict(write({}))).toBe(false);
  });

  it.each([
    'strictNullChecks',
    'noImplicitAny',
    'strictFunctionTypes',
    'strictBindCallApply',
    'strictPropertyInitialization',
    'noImplicitThis',
    'alwaysStrict',
    'useUnknownInCatchVariables',
  ])('rejects strict true with %s off', (flag) => {
    expect(isStrict(write({ strict: true, [flag]: false }))).toBe(false);
  });
});
