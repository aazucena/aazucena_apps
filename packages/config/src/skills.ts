import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export interface SkillInfo {
  name: string;
  path: string;
  description: string;
}

export interface SkillTarget {
  tool: string;
  /** Project skills folder, relative to the repo root. */
  dir: string;
  /** The official doc that names the folder. */
  docs: string;
}

/** Project skills folders, each taken from the tool's own docs (cited in skills/README.md). */
export const SKILL_TARGETS: readonly SkillTarget[] = [
  {
    tool: 'Claude Code',
    dir: '.claude/skills',
    docs: 'https://code.claude.com/docs/en/skills',
  },
  {
    tool: 'Codex CLI and Gemini CLI',
    dir: '.agents/skills',
    docs: 'https://developers.openai.com/codex/skills',
  },
];

function frontmatterValue(markdown: string, key: string): string {
  const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown)?.[1] ?? '';
  const line = block.split(/\r?\n/).find((l) => l.startsWith(`${key}:`));
  return line ? line.slice(key.length + 1).trim() : '';
}

/** Every `<root>/<name>/SKILL.md`, sorted by folder name. */
export function listSkills(root: string): SkillInfo[] {
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .sort()
    .filter(
      (name) =>
        existsSync(join(root, name, 'SKILL.md')) && statSync(join(root, name)).isDirectory(),
    )
    .map((folder) => {
      const markdown = readFileSync(join(root, folder, 'SKILL.md'), 'utf8');
      return {
        name: frontmatterValue(markdown, 'name') || folder,
        path: join(root, folder),
        description: frontmatterValue(markdown, 'description'),
      };
    });
}

/** List entries (lines starting with `- `) under the `## Edge cases` heading. */
export function edgeCaseCount(markdown: string): number {
  const match = /^## Edge cases[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(markdown);
  if (!match) return 0;
  return (match[1] ?? '').split('\n').filter((line) => line.startsWith('- ')).length;
}

const PATH = /^[\w.-][\w./-]*$/;
const TOP_DIRS = ['apps/', 'packages/', 'services/', 'docs/', 'scripts/', 'skills/'];
const PNPM_BUILTINS = ['exec', 'dlx', 'install', 'add', 'run'];
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Why a skill's name is unusable, or null. The name must match its folder and be kebab-case. */
export function skillNameProblem(skill: SkillInfo): string | null {
  const folder = skill.path.split(/[\\/]/).pop() ?? '';
  if (!NAME.test(skill.name)) return `name "${skill.name}" is not kebab-case (a-z, 0-9, hyphens)`;
  if (skill.name !== folder) return `name "${skill.name}" differs from its folder "${folder}"`;
  return null;
}

/**
 * Backticked repo paths (a `/` and either an extension, a trailing `/`, or a known top-level
 * folder; `#anchors` removed) and `pnpm` references, normalized to `pnpm <script>` (root script),
 * `pnpm --filter <workspace> <script>` or `pnpm turbo <task>`. Placeholders, globs, URLs and
 * package names (`@scope/x`) are skipped. Duplicates are removed.
 */
export function referencedPaths(markdown: string): string[] {
  const found = new Set<string>();
  for (const match of markdown.matchAll(/`([^`\n]+)`/g)) {
    const code = (match[1] ?? '').trim();
    const pnpm = /^pnpm\s+(?:--filter\s+(\S+)\s+)?(?:(turbo)\s+)?(?:run\s+)?([a-z][\w:-]*)/.exec(
      code,
    );
    if (pnpm) {
      const [, workspace, turbo, script = ''] = pnpm;
      if (!workspace && !turbo && PNPM_BUILTINS.includes(script)) continue;
      found.add(
        workspace
          ? `pnpm --filter ${workspace} ${script}`
          : turbo
            ? `pnpm turbo ${script}`
            : `pnpm ${script}`,
      );
      continue;
    }
    const path = code.split('#')[0] ?? '';
    if (!path.includes('/') || !PATH.test(path) || /^[a-z]+:/i.test(code)) continue;
    if (!/(\.\w+|\/)$/.test(path) && !TOP_DIRS.some((dir) => path.startsWith(dir))) continue;
    found.add(path);
  }
  return [...found];
}
