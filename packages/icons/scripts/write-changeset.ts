import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { IconManifest } from './manifest/types';

const REPO_ROOT = resolve(import.meta.dirname, '../../..');
const DEFAULT_MANIFEST = join(REPO_ROOT, 'apps/cms/src/icon-field/icon-manifest.json');
const DEFAULT_OUT_DIR = join(REPO_ROOT, '.changeset');

/** Writes the changeset for an icon package update; the versions come from the regenerated manifest. */
export function writeChangeset(
  manifestPath: string = DEFAULT_MANIFEST,
  outDir: string = DEFAULT_OUT_DIR,
): string {
  const { version } = JSON.parse(readFileSync(manifestPath, 'utf8')) as IconManifest;
  const file = join(outDir, `icon-packages-${version.mynaui}-${version.simpleIcons}.md`);
  const summary = `Update icon packages (mynaui ${version.mynaui}, simple-icons ${version.simpleIcons})`;
  mkdirSync(outDir, { recursive: true });
  writeFileSync(file, `---\n'@aazucena/icons': patch\n---\n\n${summary}\n`);
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [outDir] = process.argv.slice(2);
  console.log(writeChangeset(DEFAULT_MANIFEST, outDir));
}
