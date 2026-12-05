import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
// @ts-expect-error base.js is untyped JavaScript
import { baseConfig } from '../eslint/base.js';

const here = dirname(fileURLToPath(import.meta.url));
const cwd = resolve(here, '../..');
const anyFixture = readFileSync(resolve(here, 'fixtures/eslint/any.ts'), 'utf8');

const eslint = new ESLint({
  cwd,
  overrideConfigFile: true,
  overrideConfig: baseConfig,
});

async function ruleIds(code: string, filePath: string) {
  const [result] = await eslint.lintText(code, { filePath: resolve(cwd, filePath) });
  return (result?.messages ?? []).filter((m) => m.severity === 2).map((m) => m.ruleId);
}

describe('shared ESLint test-file rules', () => {
  it('rejects any in a __tests__ file', async () => {
    const ids = await ruleIds(anyFixture, 'src/foo/__tests__/any.test.ts');
    expect(ids.filter((id) => id === '@typescript-eslint/no-explicit-any')).toHaveLength(1);
  });

  it('rejects any in an e2e file', async () => {
    const ids = await ruleIds(anyFixture, 'e2e/any.ts');
    expect(ids).toContain('@typescript-eslint/no-explicit-any');
  });

  it('leaves any alone outside test files', async () => {
    const ids = await ruleIds(anyFixture, 'src/foo.ts');
    expect(ids).not.toContain('@typescript-eslint/no-explicit-any');
  });

  it('requires a description on ts-expect-error in tests', async () => {
    const bare = '// @ts-expect-error\nexport const a: number = "x"\n';
    const described = '// @ts-expect-error intentional mismatch\nexport const a: number = "x"\n';
    expect(await ruleIds(bare, 'src/__tests__/a.test.ts')).toContain(
      '@typescript-eslint/ban-ts-comment',
    );
    expect(await ruleIds(described, 'src/__tests__/a.test.ts')).not.toContain(
      '@typescript-eslint/ban-ts-comment',
    );
  });

  it('bans ts-ignore in tests', async () => {
    const code = '// @ts-ignore\nexport const a: number = "x"\n';
    expect(await ruleIds(code, 'src/__tests__/a.test.ts')).toContain(
      '@typescript-eslint/ban-ts-comment',
    );
  });
});
