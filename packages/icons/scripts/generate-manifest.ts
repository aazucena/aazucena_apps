import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildBrandManifest, buildManifest } from './manifest/build';
import type { IconManifest } from './manifest/types';

const FIELD_DIR = resolve(import.meta.dirname, '../../../apps/cms/src/icon-field');

function write(file: string, manifest: IconManifest): void {
  const output = resolve(FIELD_DIR, file);
  // One icon per line keeps diffs reviewable; the file is valid JSON.
  const lines = manifest.icons.map((icon) => `    ${JSON.stringify(icon)}`).join(',\n');
  const body = `{\n  "version": ${JSON.stringify(manifest.version)},\n  "icons": [\n${lines}\n  ]\n}\n`;
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, body);
  console.log(`Wrote ${manifest.icons.length} icons to ${output}`);
}

write('icon-manifest.json', buildManifest());
write('brand-manifest.json', buildBrandManifest());
