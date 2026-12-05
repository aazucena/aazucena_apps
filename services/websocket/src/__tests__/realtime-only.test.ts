import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');

function readAllUnder(dir: string): string {
  return readdirSync(join(root, dir), { withFileTypes: true })
    .map((entry) =>
      entry.isDirectory() && entry.name === '__tests__'
        ? ''
        : entry.isDirectory()
          ? readAllUnder(join(dir, entry.name))
          : entry.name.endsWith('.ts')
            ? readFileSync(join(root, dir, entry.name), 'utf8')
            : '',
    )
    .join('\n');
}

describe('realtime-only service', () => {
  it('keeps the service realtime-only', () => {
    const src = readAllUnder('src');
    for (const banned of [
      'node-cron',
      'INTERNAL_INGEST_URL',
      'INGESTION_SECRET_KEY',
      'PULSE_CRON',
      'MONITORS_CONFIG',
      './heartbeat',
    ])
      expect(src).not.toContain(banned);
    expect(existsSync(join(root, 'monitors.json'))).toBe(false);
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(pkg.dependencies).not.toHaveProperty('node-cron');
    expect(pkg.devDependencies).not.toHaveProperty('@types/node-cron');
  });
});
