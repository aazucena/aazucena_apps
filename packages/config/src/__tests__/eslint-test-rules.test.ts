import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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

const here = dirname(fileURLToPath(import.meta.url));
const cwd = resolve(here, '../..');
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
