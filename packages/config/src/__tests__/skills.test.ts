import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  SKILL_TARGETS,
  edgeCaseCount,
  listSkills,
  referencedPaths,
  skillNameProblem,
} from '../skills';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/skills');

interface Manifest {
  scripts?: Record<string, string>;
}

function readScripts(file: string): Set<string> | null {
  if (!existsSync(file)) return null;
  return new Set(Object.keys((JSON.parse(readFileSync(file, 'utf8')) as Manifest).scripts ?? {}));
}

/** Finds a workspace by its package name or folder name. */
function workspaceScripts(name: string): Set<string> | null {
  for (const group of ['apps', 'packages', 'services']) {
    for (const dir of readdirSync(join(ROOT, group))) {
      const file = join(ROOT, group, dir, 'package.json');
      if (!existsSync(file)) continue;
      const pkg = JSON.parse(readFileSync(file, 'utf8')) as Manifest & { name?: string };
      if (dir === name || pkg.name === name) return readScripts(file);
    }
  }
  return null;
}

/** A reference is `pnpm x` (root script), `pnpm --filter ws x` (that workspace) or `pnpm turbo x` (turbo task). */
function scriptExists(ref: string): boolean {
  const filter = /^pnpm --filter (\S+) (\S+)$/.exec(ref);
  if (filter) return workspaceScripts(filter[1]!)?.has(filter[2]!) ?? false;
  const turbo = /^pnpm turbo (\S+)$/.exec(ref);
  if (turbo) {
    const tasks = JSON.parse(readFileSync(join(ROOT, 'turbo.json'), 'utf8')) as { tasks?: object };
    return turbo[1]! in (tasks.tasks ?? {});
  }
  return readScripts(join(ROOT, 'package.json'))?.has(ref.slice(5)) ?? false;
}

function missingReferences(root: string, markdown: string): string[] {
  return referencedPaths(markdown).filter((ref) =>
    ref.startsWith('pnpm ') ? !scriptExists(ref) : !existsSync(join(root, ref)),
  );
}

describe('referencedPaths', () => {
  it('finds backticked repo paths and pnpm scripts, and skips placeholders', () => {
    const md = [
      'Use `packages/config/src/a11y.ts` and `docs/phase-5-testing.md#playwright`.',
      'Run `pnpm skills:sync` or `pnpm --filter portfolio e2e:full` or `pnpm turbo e2e --filter=<app>`.',
      'Not paths: `apps/<app>/e2e/`, `@aazucena/config/playwright`, `https://x.dev/a/b.ts`, `a/b*.ts`.',
    ].join('\n');
    expect(referencedPaths(md).sort()).toEqual(
      [
        'docs/phase-5-testing.md',
        'packages/config/src/a11y.ts',
        'pnpm --filter portfolio e2e:full',
        'pnpm skills:sync',
        'pnpm turbo e2e',
      ].sort(),
    );
  });

  it('flags a fixture skill that cites a file that does not exist', () => {
    const skill = listSkills(FIXTURES).find((s) => s.name === 'bad-path')!;
    const body = readFileSync(join(skill.path, 'SKILL.md'), 'utf8');
    expect(missingReferences(ROOT, body)).toEqual(['e2e/missing.ts']);
  });

  it('flags root and workspace scripts that do not exist, and an extensionless wrong path', () => {
    const skill = listSkills(FIXTURES).find((s) => s.name === 'bad-script')!;
    const body = readFileSync(join(skill.path, 'SKILL.md'), 'utf8');
    expect(missingReferences(ROOT, body).sort()).toEqual(
      ['apps/portfolio/e2e/support/foo', 'pnpm e2e', 'pnpm --filter portfolio nope'].sort(),
    );
  });
});

describe('skillNameProblem', () => {
  it('rejects a name that differs from its folder or is not kebab-case', () => {
    const skill = listSkills(FIXTURES).find((s) => basename(s.path) === 'bad-name')!;
    expect(skillNameProblem(skill)).toMatch(/Other_Name/);
    expect(skillNameProblem({ name: 'ok-name', path: '/x/ok-name', description: '' })).toBeNull();
    expect(skillNameProblem({ name: 'ok-name', path: '/x/other', description: '' })).toMatch(
      /folder/,
    );
    expect(skillNameProblem({ name: '../x', path: '/x/x', description: '' })).toMatch(/\.\.\/x/);
  });
});

describe('edgeCaseCount', () => {
  it('counts the list entries under the Edge cases heading only', () => {
    const md = '## Edge cases\n\n- one\n- two\n\n## Other\n\n- not counted\n';
    expect(edgeCaseCount(md)).toBe(2);
    expect(edgeCaseCount('# none\n')).toBe(0);
  });
});

describe('skills/', () => {
  const skills = listSkills(join(ROOT, 'skills'));

  it('has at least the e2e-testing skill', () => {
    expect(skills.map((s) => s.name)).toContain('e2e-testing');
  });

  for (const skill of skills) {
    describe(skill.name, () => {
      const body = readFileSync(join(skill.path, 'SKILL.md'), 'utf8');

      it('has a name equal to its folder, in kebab-case', () => {
        expect(skillNameProblem(skill)).toBeNull();
      });

      it('has a description that starts with "Use when"', () => {
        expect(skill.description).toMatch(/^Use when /);
      });

      it('has an Edge cases section with at least three entries', () => {
        expect(edgeCaseCount(body)).toBeGreaterThanOrEqual(3);
      });

      it('references only paths and pnpm scripts that exist', () => {
        expect(missingReferences(ROOT, body)).toEqual([]);
      });
    });
  }

  it('lists every skill folder in skills/README.md and every sync target with its doc URL', () => {
    const readme = readFileSync(join(ROOT, 'skills/README.md'), 'utf8');
    for (const skill of skills) expect(readme).toContain(`\`${skill.name}\``);
    for (const target of SKILL_TARGETS) {
      expect(readme).toContain(target.dir);
      expect(readme).toContain(target.docs);
    }
  });
});
