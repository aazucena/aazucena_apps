import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ESLint, type Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
// @ts-expect-error the eslint presets are untyped JavaScript
import { baseConfig } from '../eslint/base.js';
// @ts-expect-error the eslint presets are untyped JavaScript
import { createLibraryConfig } from '../eslint/library.js';
// @ts-expect-error the eslint presets are untyped JavaScript
import astroConfig from '../eslint/astro.js';
// @ts-expect-error the eslint presets are untyped JavaScript
import reactConfig from '../eslint/react.js';
// @ts-expect-error the eslint presets are untyped JavaScript
import { createNextConfig } from '../eslint/next.js';
// @ts-expect-error the eslint presets are untyped JavaScript
import { createNextConfig as createNextjsConfig } from '../eslint/nextjs.js';

const here = dirname(fileURLToPath(import.meta.url));
const cwd = resolve(here, '../..');
const repoRoot = resolve(cwd, '../..');
const anyFixture = readFileSync(resolve(here, 'fixtures/eslint/any.ts'), 'utf8');
const fixturePath = 'src/__tests__/fixtures/eslint/any.ts';
const ANY = '@typescript-eslint/no-explicit-any';
const TS_COMMENT = '@typescript-eslint/ban-ts-comment';

function linter(config: Linter.Config[]) {
  return new ESLint({ cwd, overrideConfigFile: true, overrideConfig: config });
}

async function errorRuleIds(eslint: ESLint, code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath: resolve(cwd, filePath) });
  expect(result, `ESLint returned no result for ${filePath}`).toBeDefined();
  return result!.messages.filter((m) => m.severity === 2).map((m) => m.ruleId);
}

const base = linter(baseConfig);

describe('shared ESLint test-file rules', () => {
  it('rejects any in a __tests__ file', async () => {
    const ids = await errorRuleIds(base, anyFixture, 'src/foo/__tests__/any.test.ts');
    expect(ids.filter((id) => id === ANY)).toHaveLength(1);
  });

  it('rejects any in an e2e file', async () => {
    expect(await errorRuleIds(base, anyFixture, 'e2e/any.ts')).toContain(ANY);
  });

  it('leaves any alone outside test files', async () => {
    expect(await errorRuleIds(base, anyFixture, 'src/foo.ts')).not.toContain(ANY);
  });

  // typescript-eslint's recommended preset sets the same options; these cases
  // pin the options of the shared block so a later edit cannot loosen them.
  it('requires a description on ts-expect-error in tests', async () => {
    const bare = '// @ts-expect-error\nexport const a: number = "x"\n';
    const described = '// @ts-expect-error intentional mismatch\nexport const a: number = "x"\n';
    expect(await errorRuleIds(base, bare, 'src/__tests__/a.test.ts')).toContain(TS_COMMENT);
    expect(await errorRuleIds(base, described, 'src/__tests__/a.test.ts')).not.toContain(
      TS_COMMENT,
    );
  });

  it('bans ts-ignore in tests', async () => {
    const code = '// @ts-ignore\nexport const a: number = "x"\n';
    expect(await errorRuleIds(base, code, 'src/__tests__/a.test.ts')).toContain(TS_COMMENT);
  });
});

// Presets that turn no-explicit-any off after baseConfig must still reject it in tests.
describe('test-file any ban survives preset overrides', () => {
  const presets: Record<string, Linter.Config[]> = {
    'library (visualization override)': createLibraryConfig({ isVisualization: true }),
    astro: astroConfig,
    react: reactConfig,
    next: createNextConfig(),
    // apps/analytics loads nextjs.js, not next.js
    nextjs: createNextjsConfig(),
  };

  for (const [name, config] of Object.entries(presets)) {
    it(`${name}: still rejects any in a __tests__ file`, async () => {
      // type-aware presets need a real file inside the tsconfig; the fixture path has __tests__ in it
      const ids = await errorRuleIds(linter(config), anyFixture, fixturePath);
      expect(ids).toContain(ANY);
    });
  }
});

// A scrollable area needs tabIndex so keyboard users can reach it (axe
// scrollable-region-focusable); a named region is the WAI pattern for it.
describe('keyboard-scrollable regions', () => {
  const TABINDEX = 'jsx-a11y/no-noninteractive-tabindex';
  const presets: Record<string, Linter.Config[]> = { react: reactConfig, next: createNextConfig() };

  for (const [name, config] of Object.entries(presets)) {
    it(`${name}: allows tabIndex on a labelled region and rejects it on a bare div`, async () => {
      const eslint = linter(config);
      // type-aware presets need a path inside the tsconfig, as in the any fixture tests
      const file = 'src/__tests__/fixtures/eslint/region.tsx';
      const region = 'export const A = () => <div role="region" aria-label="x" tabIndex={0} />\n';
      const bare = 'export const A = () => <div tabIndex={0} />\n';
      expect(await errorRuleIds(eslint, region, file)).not.toContain(TABINDEX);
      expect(await errorRuleIds(eslint, bare, file)).toContain(TABINDEX);
    });
  }
});

// Each workspace's own eslint.config.* is the one the lint script and the commit
// gate run, so the any ban has to hold there and not only in the shared presets.
// typescript-eslint resolves tsconfig roots from the process cwd, so a workspace
// config is linted in its own process, from its own directory, as the lint script does.
const eslintEntry = pathToFileURL(createRequire(import.meta.url).resolve('eslint')).href;

// The child lints with lintText (not --stdin): for a type-aware config the CLI's
// stdin mode reads the file's disk text for existing paths and misses the fixture.
const childScript = `
  import { ESLint } from ${JSON.stringify(eslintEntry)};
  const [file, code] = JSON.parse(process.argv[1]);
  const [result] = await new ESLint({ cwd: process.cwd() }).lintText(code, { filePath: file });
  console.log(JSON.stringify(result.messages));
`;

/** Error rule ids from linting `code` as `file` with the config of `workspace`. */
function lintInWorkspace(workspace: string, file: string, code: string): (string | null)[] {
  const dir = resolve(repoRoot, workspace);
  // lintText needs a path the config's files globs match; type-aware configs also
  // need a file their tsconfig includes, so each path exists on disk.
  expect(existsSync(resolve(dir, file)), `${workspace}/${file} must exist`).toBe(true);
  const run = spawnSync(
    process.execPath,
    ['--input-type=module', '-e', childScript, JSON.stringify([resolve(dir, file), code])],
    { cwd: dir, encoding: 'utf8', timeout: 90_000 },
  );
  expect(run.status, run.stderr).toBe(0);
  const messages = JSON.parse(run.stdout) as { severity: number; ruleId: string | null }[];
  return messages.filter((m) => m.severity === 2).map((m) => m.ruleId);
}

describe('the real workspace configs', () => {
  const workspaces: Record<string, string> = {
    'apps/portfolio': 'src/lib/utils/__tests__/watermark.test.ts',
    'apps/analytics': 'src/__tests__/proxy.test.ts',
    'apps/cms': 'src/__tests__/schemas.test.ts',
    'packages/config': 'src/__tests__/deploy-config.test.ts',
  };

  for (const [workspace, file] of Object.entries(workspaces)) {
    it(`${workspace}: flags any in a test file`, () => {
      expect(lintInWorkspace(workspace, file, anyFixture)).toContain(ANY);
    }, 120_000);
  }
});

describe('test files under scripts/', () => {
  it('are linted, so any is an error in them', () => {
    const file = 'scripts/manifest/__tests__/manifest.test.ts';
    expect(lintInWorkspace('packages/icons', file, anyFixture)).toContain(ANY);
  }, 120_000);
});

describe('the websocket service', () => {
  it('has a lint script', () => {
    const pkg = JSON.parse(
      readFileSync(resolve(repoRoot, 'services/websocket/package.json'), 'utf8'),
    );
    expect(pkg.scripts.lint).toBeTruthy();
  });

  it('lints its tests: any is an error', () => {
    expect(
      lintInWorkspace('services/websocket', 'src/__tests__/token.test.ts', anyFixture),
    ).toContain(ANY);
  }, 120_000);
});
