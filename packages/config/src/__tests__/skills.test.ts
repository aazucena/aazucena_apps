import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SKILL_TARGETS, edgeCaseCount, listSkills, referencedPaths } from '../skills';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/skills');

/** Script names a `pnpm <name>` reference may point at: every package.json and turbo task. */
function knownScripts(): Set<string> {
  const names = new Set<string>();
  const manifests = [join(ROOT, 'package.json')];
  for (const group of ['apps', 'packages', 'services']) {
    for (const dir of readdirSync(join(ROOT, group))) {
      manifests.push(join(ROOT, group, dir, 'package.json'));
    }
  }
  for (const file of manifests) {
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, 'utf8')) as { scripts?: Record<string, string> };
    for (const name of Object.keys(pkg.scripts ?? {})) names.add(name);
  }
  const turbo = JSON.parse(readFileSync(join(ROOT, 'turbo.json'), 'utf8')) as {
    tasks?: Record<string, unknown>;
  };
  for (const name of Object.keys(turbo.tasks ?? {})) names.add(name);
  return names;
}

function missingReferences(root: string, markdown: string): string[] {
  const scripts = knownScripts();
  return referencedPaths(markdown).filter((ref) =>
    ref.startsWith('pnpm ') ? !scripts.has(ref.slice(5)) : !existsSync(join(root, ref)),
  );
}

describe('referencedPaths', () => {
  it('finds backticked repo paths and pnpm scripts, and skips placeholders', () => {
    const md = [
      'Use `packages/config/src/a11y.ts` and `docs/phase-5-testing.md#playwright`.',
      'Run `pnpm e2e` or `pnpm --filter portfolio e2e:full` or `pnpm turbo e2e --filter=<app>`.',
      'Not paths: `apps/<app>/e2e/`, `@aazucena/config/playwright`, `https://x.dev/a/b.ts`, `a/b*.ts`.',
    ].join('\n');
    expect(referencedPaths(md).sort()).toEqual(
      [
        'docs/phase-5-testing.md',
        'packages/config/src/a11y.ts',
        'pnpm e2e',
        'pnpm e2e:full',
      ].sort(),
    );
  });

  it('flags a fixture skill that cites a file that does not exist', () => {
    const [skill] = listSkills(FIXTURES);
    const body = readFileSync(join(skill!.path, 'SKILL.md'), 'utf8');
    expect(missingReferences(ROOT, body)).toEqual(['e2e/missing.ts']);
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
