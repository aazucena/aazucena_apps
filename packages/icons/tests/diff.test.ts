import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { diffManifests } from '../scripts/manifest/diff';
import type { IconEntry, IconManifest } from '../scripts/manifest/types';

const icon = (name: string, over: Partial<IconEntry> = {}): IconEntry => ({
  name,
  group: 'g',
  source: 'mynaui',
  style: 'regular',
  tags: [],
  svg: `<svg>${name}</svg>`,
  ...over,
});
const manifest = (...icons: IconEntry[]): IconManifest => ({
  version: { mynaui: '0.4.12', simpleIcons: '13.16.0' },
  icons,
});

describe('diffManifests', () => {
  it('reports added and removed by name, sorted', () => {
    const base = manifest(icon('B'), icon('A'), icon('Keep'));
    const head = manifest(icon('Keep'), icon('Z'), icon('C'));
    expect(diffManifests(base, head)).toEqual({
      added: ['C', 'Z'],
      removed: ['A', 'B'],
      redrawn: [],
    });
  });

  it('counts a shadowed name as redrawn, not removed', () => {
    const base = manifest(icon('Kofi'));
    const head = manifest(icon('Kofi', { source: 'custom', svg: '<svg>custom</svg>' }));
    expect(diffManifests(base, head)).toEqual({ added: [], removed: [], redrawn: ['Kofi'] });
  });

  it('diffs identical manifests empty', () => {
    const m = manifest(icon('A'), icon('B'));
    expect(diffManifests(m, m)).toEqual({ added: [], removed: [], redrawn: [] });
  });
});

describe('manifest-diff CLI', () => {
  const dir = mkdtempSync(join(tmpdir(), 'manifest-diff-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const write = (file: string, m: IconManifest) => {
    const path = join(dir, file);
    writeFileSync(path, JSON.stringify(m));
    return path;
  };
  const run = (...args: string[]) =>
    spawnSync(
      process.execPath,
      ['--import', 'tsx', resolve(__dirname, '../scripts/manifest-diff.ts'), ...args],
      { cwd: resolve(__dirname, '..'), encoding: 'utf8' },
    );

  it('exits 1 on a removed name', () => {
    const result = run(
      write('base.json', manifest(icon('A'), icon('B'))),
      write('head.json', manifest(icon('A'))),
    );
    expect(result.status).toBe(1);
    expect(result.stdout).toContain('B');
  });

  it('exits 0 when nothing was removed', () => {
    const result = run(
      write('b2.json', manifest(icon('A'))),
      write('h2.json', manifest(icon('A'), icon('N'))),
    );
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('N');
  });

  it('exits 2 with usage on missing or unreadable args', () => {
    expect(run().status).toBe(2);
    const bad = run(join(dir, 'nope.json'), join(dir, 'also-nope.json'));
    expect(bad.status).toBe(2);
    expect(bad.stderr).toContain('Usage');
  });
});
