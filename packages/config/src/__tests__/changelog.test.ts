import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '../../../..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

let dir: string;
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Test',
  GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test',
  GIT_COMMITTER_EMAIL: 'test@example.com',
};
const run = (cmd: string, args: string[]) =>
  execFileSync(cmd, args, { cwd: dir, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
const git = (...args: string[]) => run('git', ['-c', 'commit.gpgsign=false', ...args]);
const commit = (subject: string) => {
  writeFileSync(join(dir, 'file.txt'), `${subject}\n`);
  git('add', 'file.txt');
  git('commit', '-q', '--no-verify', '-m', subject);
};
const cliff = () => run(join(ROOT, 'node_modules/.bin/git-cliff'), []);

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'changelog-'));
  git('init', '-q', '-b', 'main');
  git('config', 'core.hooksPath', '/dev/null');
  copyFileSync(join(ROOT, 'cliff.toml'), join(dir, 'cliff.toml'));
  commit('✨ feat: one');
  commit('🐛 fix: two');
  commit('✅ test: move __tests__');
}, 30_000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('changelog generation', () => {
  it('the pre-commit hook no longer runs git-cliff', () => {
    const hook = read('.husky/pre-commit');
    expect(hook).not.toContain('git-cliff');
    expect(hook).not.toContain('CHANGELOG.md');
    expect(hook).toContain('lint-staged');
  });

  it('version-packages regenerates the changelog', () => {
    const { scripts } = JSON.parse(read('package.json'));
    expect(scripts['version-packages']).toBe('changeset version && pnpm changelog');
    expect(scripts.changelog).toMatch(/^git-cliff .*--output CHANGELOG\.md/);
  });

  it('changelog formats its output with Prettier', () => {
    const { scripts } = JSON.parse(read('package.json'));
    expect(scripts.changelog).toMatch(/&& (pnpm exec )?prettier --write CHANGELOG\.md$/);
  });

  it('the changelog lists every commit, including the newest', () => {
    const out = cliff();
    expect(out).toContain('One');
    expect(out).toContain('Two');
  });

  it('__tests__ survives Prettier', async () => {
    const path = join(ROOT, 'CHANGELOG.md');
    const config = await resolveConfig(path);
    const out = await format(cliff(), { ...config, filepath: path });
    expect(out).toContain('Move \\_\\_tests\\_\\_');
    expect(out).not.toContain('**tests**');
    expect(out).not.toContain('\\\\_');
  });
});
