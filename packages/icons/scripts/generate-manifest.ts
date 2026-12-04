import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { buildManifest } from './manifest/build';

const OUTPUT = resolve(import.meta.dirname, '../../../apps/cms/src/icon-field/icon-manifest.json');

const manifest = buildManifest();

// One icon per line keeps diffs reviewable; the file is valid JSON.
const lines = manifest.icons.map((icon) => `    ${JSON.stringify(icon)}`).join(',\n');
const body = `{\n  "version": ${JSON.stringify(manifest.version)},\n  "icons": [\n${lines}\n  ]\n}\n`;

mkdirSync(dirname(OUTPUT), { recursive: true });
writeFileSync(OUTPUT, body);
console.log(`Wrote ${manifest.icons.length} icons to ${OUTPUT}`);
