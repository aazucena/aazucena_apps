import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findSecrets } from '../secrets';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');
const fixtureDir = 'packages/config/src/__tests__/fixtures/secrets';

// Tracked files the scan skips, each for a stated reason. Do not loosen the patterns instead.
const EXCLUDED = [
  /(^|\/)pnpm-lock\.yaml$/, // integrity hashes look like keys
  /(^|\/)package-lock\.json$/, // integrity hashes look like keys
  /^services\/[^/]+\/openapi\.json$/, // generated API contracts, no credentials
  /^apps\/cms\/src\/icon-field\/(icon|brand)-manifest\.json$/, // generated icon name lists
  /^apps\/cms\/src\/extensions\/documentation\/.*full_documentation\.json$/, // generated Strapi OpenAPI document
  /(^|\/)node_modules\//, // not tracked; named so a vendored copy is never scanned
  new RegExp(`^${fixtureDir}/`), // planted secrets that prove the scan works
];

function trackedConfigFiles(): string[] {
  const out = execFileSync(
    'git',
    [
      'ls-files',
      '*.json',
      '*.yml',
      '*.yaml',
      '*.mjs',
      '*.toml',
      '*.js',
      '*.cjs',
      '*.ts',
      '*.py',
      '*.sh',
      'Dockerfile*',
      '**/Dockerfile*',
      // env templates only; a pathspec ending in .example/.template never matches a plain .env
      '.env*.example',
      '**/.env*.example',
      '.env.template',
      '**/.env.template',
    ],
    { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  return [...new Set(out.split('\n').filter(Boolean))].filter(
    (file) => !EXCLUDED.some((rule) => rule.test(file)),
  );
}

describe('committed secrets', () => {
  it('the scan finds a planted secret', () => {
    const hits = findSecrets(['planted.yml'], resolve(repoRoot, fixtureDir));
    expect(hits).toContainEqual({ file: 'planted.yml', line: 2, pattern: 'sk- API key' });
    expect(hits.map((hit) => hit.pattern)).toEqual(
      expect.arrayContaining(['private key block', 'URL with credentials']),
    );
  });

  it('a placeholder on the same line does not hide a real hit', () => {
    const hits = findSecrets(['mixed.yml'], resolve(repoRoot, fixtureDir));
    expect(hits).toEqual([{ file: 'mixed.yml', line: 2, pattern: 'sk- API key' }]);
  });

  it('the scan catches a planted secret in a .py and a .sh file', () => {
    const dir = resolve(repoRoot, fixtureDir);
    expect(findSecrets(['planted.py'], dir)).toContainEqual({
      file: 'planted.py',
      line: 2,
      pattern: 'URL with credentials',
    });
    expect(findSecrets(['planted.sh'], dir)).toContainEqual({
      file: 'planted.sh',
      line: 2,
      pattern: 'sk- API key',
    });
  });

  it('the real scan covers source, script and Dockerfile files', () => {
    const files = trackedConfigFiles();
    for (const ext of ['.ts', '.py', '.sh', '.js']) {
      expect(
        files.some((file) => file.endsWith(ext)),
        ext,
      ).toBe(true);
    }
    expect(files.some((file) => /(^|\/)Dockerfile/.test(file))).toBe(true);
  });

  it('the scan lets a placeholder through', () => {
    expect(findSecrets(['placeholder.yml'], resolve(repoRoot, fixtureDir))).toEqual([]);
  });

  it('the real scan skips the fixture directory', () => {
    expect(trackedConfigFiles().some((file) => file.startsWith(fixtureDir))).toBe(false);
  });

  it('tracked config files carry no secrets', () => {
    // A failure lists file, line and pattern name only. Never the value.
    expect(findSecrets(trackedConfigFiles(), repoRoot)).toEqual([]);
  });
});
