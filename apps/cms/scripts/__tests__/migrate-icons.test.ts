import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const script = path.join(__dirname, '..', 'migrate-icons.js');
const { parseArgs } = require(script) as {
  parseArgs: (argv: string[]) => { mode: string; report: string };
};

describe('migrate-icons parseArgs', () => {
  it('reads the mode and the report path', () => {
    expect(parseArgs([])).toEqual({
      mode: 'dry-run',
      report: path.join('.tmp', 'icon-migration-report.json'),
    });
    expect(parseArgs(['--write', '--report', 'out.json'])).toEqual({
      mode: 'write',
      report: 'out.json',
    });
  });

  it('refuses --report with no path', () => {
    expect(() => parseArgs(['--write', '--report'])).toThrow(/--report needs a path/);
  });

  it('refuses --report followed by another flag', () => {
    expect(() => parseArgs(['--report', '--write'])).toThrow(/--report needs a path/);
  });

  it('refuses two modes', () => {
    expect(() => parseArgs(['--write', '--check'])).toThrow(/Pick one of/);
  });
});

describe('migrate-icons command line', () => {
  it('exits 2 with the usage before Strapi boots when --report has no path', () => {
    // Bad arguments never reach compileStrapi. The cwd is not a Strapi app, so a regression fails
    // fast instead of connecting to a database.
    const result = spawnSync(process.execPath, [script, '--write', '--report'], {
      cwd: os.tmpdir(),
      encoding: 'utf8',
      timeout: 10_000,
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('--report needs a path');
    expect(result.stderr).toContain('Usage: node scripts/migrate-icons.js');
  });
});
