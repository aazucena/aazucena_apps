import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const root = resolve(fileURLToPath(import.meta.url), '../../../../..');
const script = join(root, 'scripts/ci/service-changed.sh');

const dirs: string[] = [];

const git = (cwd: string, ...args: string[]): string =>
  execFileSync(
    'git',
    [
      '-c',
      'user.name=test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'commit.gpgsign=false',
      ...args,
    ],
    { cwd, encoding: 'utf8' },
  );

const write = (repo: string, file: string): void => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), `${file}\n${Math.random()}\n`);
};

/** A repo with `main` holding a base commit and a feature branch that changes `changed`. */
const makeRepo = (changed: string[]): string => {
  const repo = mkdtempSync(join(tmpdir(), 'service-changed-'));
  dirs.push(repo);
  git(repo, 'init', '-q', '-b', 'main');
  for (const file of ['services/a/one.txt', 'services/b/two.txt', 'shared/ids.ts'])
    write(repo, file);
  git(repo, 'add', '.');
  git(repo, 'commit', '-q', '-m', 'base');
  git(repo, 'checkout', '-q', '-b', 'feature');
  for (const file of changed) write(repo, file);
  if (changed.length > 0) {
    git(repo, 'add', '.');
    git(repo, 'commit', '-q', '-m', 'feature');
  }
  return repo;
};

const run = (repo: string, base: string, ...paths: string[]) => {
  const result = spawnSync('bash', [script, base, ...paths], { cwd: repo, encoding: 'utf8' });
  return { code: result.status, out: result.stdout.trim() };
};

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('scripts/ci/service-changed.sh', () => {
  it('reports changed when a listed path changed', () => {
    const repo = makeRepo(['services/a/one.txt']);
    const { code, out } = run(repo, 'main', 'services/a');
    expect(code).toBe(0);
    expect(out).toBe('service-changed: changed (services/a)');
  });

  it('reports unchanged when only other paths changed', () => {
    const repo = makeRepo(['services/b/two.txt']);
    const { code, out } = run(repo, 'main', 'services/a', 'shared/ids.ts');
    expect(code).toBe(1);
    expect(out).toBe('service-changed: unchanged, skipping');
  });

  it('reports changed when a shared file outside the service changed', () => {
    const repo = makeRepo(['shared/ids.ts']);
    const { code, out } = run(repo, 'main', 'services/a', 'shared/ids.ts');
    expect(code).toBe(0);
    expect(out).toContain('changed');
  });

  it('fails open when the base ref is missing', () => {
    const repo = makeRepo(['services/b/two.txt']);
    const { code, out } = run(repo, 'FETCH_HEAD', 'services/a');
    expect(code).toBe(0);
    expect(out).toContain('fail open');
  });

  it('fails open when there is no merge base', () => {
    const repo = makeRepo([]);
    git(repo, 'checkout', '-q', '--orphan', 'other');
    write(repo, 'unrelated.txt');
    git(repo, 'add', 'unrelated.txt');
    git(repo, 'commit', '-q', '-m', 'orphan');
    const { code, out } = run(repo, 'main', 'services/a');
    expect(code).toBe(0);
    expect(out).toContain('fail open');
  });
});
