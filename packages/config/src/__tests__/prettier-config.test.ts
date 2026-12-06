import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { format, resolveConfig } from 'prettier';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '../../../..');
const fixtureDir = join(here, 'fixtures/prettier');
const inputPath = join(fixtureDir, 'input.tsx');

describe('prettier config', () => {
  it('the root config resolves for a tsx file', async () => {
    const config = await resolveConfig(inputPath, { config: join(repoRoot, '.prettierrc.mjs') });
    expect(config).toMatchObject({
      printWidth: 100,
      singleQuote: true,
      trailingComma: 'all',
      semi: true,
    });
    // FINDING: prettier-plugin-tailwindcss is installed but not configured, so the repo
    // config loads no plugins and does not sort Tailwind classes.
    expect(config?.plugins ?? []).toEqual([]);
  });

  it('formatting the fixture gives the committed output', async () => {
    const config = await resolveConfig(inputPath, { config: join(repoRoot, '.prettierrc.mjs') });
    const input = readFileSync(inputPath, 'utf8');
    const expected = readFileSync(join(fixtureDir, 'expected.tsx'), 'utf8');
    expect(input).not.toBe(expected);
    expect(await format(input, { ...config, filepath: inputPath })).toBe(expected);
  });
});
