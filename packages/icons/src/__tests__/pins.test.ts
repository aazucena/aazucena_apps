import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../../../..');
const read = (path: string) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));

const iconsPkg = read('packages/icons/package.json');
const portfolioPkg = read('apps/portfolio/package.json');
const cmsPkg = read('apps/cms/package.json');

const EXACT = /^\d+\.\d+\.\d+$/;
const names = ['@mynaui/icons-react', '@mynaui/icons', '@icons-pack/react-simple-icons'];

function declared(pkg: Record<string, Record<string, string>>, name: string) {
  return pkg.dependencies?.[name] ?? pkg.devDependencies?.[name];
}

describe('icon package pins', () => {
  for (const [label, pkg] of [
    ['packages/icons', iconsPkg],
    ['apps/portfolio', portfolioPkg],
  ] as const) {
    for (const name of names) {
      const version = declared(pkg, name);
      if (version === undefined) continue;
      it(`${label} pins ${name} exactly`, () => {
        expect(version).toMatch(EXACT);
      });
    }
  }

  it('the two mynaui packages share one version', () => {
    const react = declared(iconsPkg, '@mynaui/icons-react');
    expect(react).toBe(declared(iconsPkg, '@mynaui/icons'));
    expect(react).toBe(declared(portfolioPkg, '@mynaui/icons-react'));
  });

  it('apps/cms does not depend on @mynaui/icons', () => {
    expect(declared(cmsPkg, '@mynaui/icons')).toBeUndefined();
  });
});
