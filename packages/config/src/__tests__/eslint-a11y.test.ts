import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
// @ts-expect-error the eslint presets are untyped JavaScript
import { a11yConfig } from '../eslint/a11y.js';
// @ts-expect-error the eslint presets are untyped JavaScript
import astroConfig from '../eslint/astro.js';

const here = dirname(fileURLToPath(import.meta.url));
const cwd = resolve(here, '../..');
const fixture = (name: string) => readFileSync(resolve(here, 'fixtures/eslint/a11y', name), 'utf8');
// type-aware presets need a path the tsconfig includes; region.tsx is an existing fixture
const filePath = resolve(cwd, 'src/__tests__/fixtures/eslint/region.tsx');

// ui, forms and layouts load the astro preset and then the a11y preset, in that order.
const eslint = new ESLint({
  cwd,
  overrideConfigFile: true,
  overrideConfig: [...astroConfig, ...a11yConfig],
});

async function errorRuleIds(code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  expect(result).toBeDefined();
  return result!.messages.filter((m) => m.severity === 2).map((m) => m.ruleId);
}

describe('the a11y preset', () => {
  it('flags an unnamed button', async () => {
    expect(await errorRuleIds(fixture('unnamed-button.tsx'))).toContain(
      'jsx-a11y/control-has-associated-label',
    );
  });

  it('flags an img without alt', async () => {
    expect(await errorRuleIds(fixture('img-no-alt.tsx'))).toContain('jsx-a11y/alt-text');
  });

  it('passes a named control', async () => {
    const ids = await errorRuleIds(fixture('named-button.tsx'));
    expect(ids.filter((id) => id?.startsWith('jsx-a11y/'))).toEqual([]);
  });
});
