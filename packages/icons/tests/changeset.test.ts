import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { writeChangeset } from '../scripts/write-changeset';

const dir = mkdtempSync(join(tmpdir(), 'icons-changeset-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('write-changeset', () => {
  it('writes one changeset named by the versions', () => {
    const manifestPath = join(dir, 'manifest.json');
    const outDir = join(dir, '.changeset');
    writeFileSync(
      manifestPath,
      JSON.stringify({ version: { mynaui: '0.5.0', simpleIcons: '13.17.1' }, icons: [] }),
    );

    const file = writeChangeset(manifestPath, outDir);

    expect(readdirSync(outDir)).toEqual(['icon-packages-0.5.0-13.17.1.md']);
    expect(file).toBe(join(outDir, 'icon-packages-0.5.0-13.17.1.md'));
    expect(readFileSync(file, 'utf8')).toBe(
      "---\n'@aazucena/icons': patch\n---\n\nUpdate icon packages (mynaui 0.5.0, simple-icons 13.17.1)\n",
    );
  });
});
