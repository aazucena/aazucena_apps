import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { diffManifests } from './manifest/diff';
import type { IconManifest } from './manifest/types';

const DEFAULT_HEAD = resolve(
  import.meta.dirname,
  '../../../apps/cms/src/icon-field/icon-manifest.json',
);
const USAGE = 'Usage: tsx scripts/manifest-diff.ts <base.json> [head.json]';

const [basePath, headPath = DEFAULT_HEAD] = process.argv.slice(2);
if (!basePath) {
  console.error(USAGE);
  process.exit(2);
}

const load = (path: string): IconManifest => {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as IconManifest;
  } catch (error) {
    console.error(`Cannot read manifest ${path}: ${(error as Error).message}\n${USAGE}`);
    process.exit(2);
  }
};

const diff = diffManifests(load(basePath), load(headPath));
for (const [label, names] of Object.entries(diff)) {
  console.log(`${label} (${names.length})`);
  for (const name of names) console.log(`  ${name}`);
}
process.exit(diff.removed.length > 0 ? 1 : 0);
