#!/usr/bin/env node
// Copies every skills/<name>/ into each tool's project skills folder (SKILL_TARGETS).
// Only folders whose name matches a source skill are replaced; other skills there stay.
// `--check` changes nothing and exits 1 when a copy is missing or stale.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SKILL_TARGETS, listSkills, skillNameProblem } from '../packages/config/src/skills.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');

function files(dir) {
  return readdirSync(dir, { recursive: true })
    .filter((f) => statSync(join(dir, f)).isFile())
    .sort();
}

function same(a, b) {
  if (!existsSync(b)) return false;
  const left = files(a);
  const right = files(b);
  if (left.join('\n') !== right.join('\n')) return false;
  return left.every((f) => readFileSync(join(a, f)).equals(readFileSync(join(b, f))));
}

const skills = listSkills(join(root, 'skills'));
const invalid = skills.map((s) => [s, skillNameProblem(s)]).filter(([, problem]) => problem);
if (invalid.length > 0) {
  for (const [skill, problem] of invalid)
    console.error(`invalid skill ${basename(skill.path)}: ${problem}`);
  process.exit(1);
}
let stale = 0;

for (const target of SKILL_TARGETS) {
  for (const skill of skills) {
    const dest = join(root, target.dir, basename(skill.path));
    const label = relative(root, dest);
    if (check) {
      if (!same(skill.path, dest)) {
        console.error(`stale: ${label}`);
        stale += 1;
      }
      continue;
    }
    mkdirSync(dirname(dest), { recursive: true });
    rmSync(dest, { recursive: true, force: true });
    cpSync(skill.path, dest, { recursive: true });
    console.log(`synced: ${label}`);
  }
}

if (check) {
  if (stale > 0) {
    console.error(`${stale} stale skill copy(ies). Run: pnpm skills:sync`);
    process.exit(1);
  }
  console.log(`skills in sync (${skills.length} skills, ${SKILL_TARGETS.length} targets)`);
}
