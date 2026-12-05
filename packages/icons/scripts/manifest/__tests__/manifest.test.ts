import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as MynaIcons from '@mynaui/icons-react';
import { describe, expect, it } from 'vitest';
import { getIconComponent, isValidIconName } from '../../../src/registry';
import { buildBrandManifest, buildManifest } from '../build';
import { kebabToPascal } from '../../../src/names';
import type { IconEntry, IconManifest } from '../types';

const CMS_MANIFEST = resolve(
  __dirname,
  '../../../../../apps/cms/src/icon-field/icon-manifest.json',
);
const CMS_BRAND_MANIFEST = resolve(
  __dirname,
  '../../../../../apps/cms/src/icon-field/brand-manifest.json',
);
const META = JSON.parse(
  readFileSync(resolve(__dirname, '../../../node_modules/@mynaui/icons/meta.json'), 'utf8'),
) as Record<string, { tags: string[] }>;

const manifest: IconManifest = buildManifest();
const brands: IconManifest = buildBrandManifest();
const render = (name: string) => renderToStaticMarkup(createElement(getIconComponent(name)));
const byName = (name: string): IconEntry | undefined =>
  manifest.icons.find((icon) => icon.name === name);

describe('icon manifest', () => {
  it('committed manifest is fresh', () => {
    expect(JSON.parse(readFileSync(CMS_MANIFEST, 'utf8'))).toEqual(manifest);
  });

  it('every mynaui name is an icons-react export', () => {
    for (const icon of manifest.icons.filter((entry) => entry.source === 'mynaui')) {
      expect(Object.keys(MynaIcons), icon.name).toContain(icon.name);
    }
  });

  it('every preview is what the site draws', () => {
    const fallback = render('__not_an_icon__');
    for (const icon of manifest.icons) {
      expect(isValidIconName(icon.name), icon.name).toBe(true);
      expect(icon.svg, icon.name).toBe(render(icon.name));
      if (icon.name !== 'Code') expect(icon.svg, icon.name).not.toBe(fallback);
    }
  });

  it('shadowed names show the custom drawing', () => {
    for (const name of ['Bug', 'Download', 'Image', 'Twitter']) {
      expect(byName(name)?.source, name).toBe('custom');
    }
  });

  it('pairs styles into one group', () => {
    expect(byName('Heart')).toMatchObject({ group: 'Heart', style: 'regular' });
    expect(byName('HeartSolid')).toMatchObject({ group: 'Heart', style: 'solid' });
  });

  it('does not pair a custom regular with a mynaui solid', () => {
    for (const name of ['X', 'Download']) {
      const regular = byName(name);
      const solid = byName(`${name}Solid`);
      expect(regular?.source, name).toBe('custom');
      expect(solid?.source, `${name}Solid`).toBe('mynaui');
      expect(regular?.group, name).not.toBe(solid?.group);
      expect(solid?.group, `${name}Solid`).toBe(`${name}Solid`);
      expect(solid?.style, `${name}Solid`).toBe('solid');
    }
  });

  it('shadowed names get name words as tags', () => {
    expect(byName('X')?.tags).toEqual(['x']);
    expect(byName('Bug')?.tags).toEqual(['bug']);
  });

  it('custom icons get name words as tags', () => {
    expect(byName('ClickHouse')?.tags).toEqual(['click', 'house']);
  });

  it('sorts by name and keeps names unique', () => {
    const names = manifest.icons.map((icon) => icon.name);
    expect(names).toEqual([...names].sort());
    expect(new Set(names).size).toBe(names.length);
  });

  it('counts', () => {
    const owned = manifest.icons.filter((icon) => ['mynaui', 'custom'].includes(icon.source));
    expect(owned.length).toBeGreaterThanOrEqual(2620);
    const names = new Set(manifest.icons.map((icon) => icon.name));
    for (const key of Object.keys(META)) {
      expect(names.has(kebabToPascal(key)), key).toBe(true);
      expect(names.has(`${kebabToPascal(key)}Solid`), key).toBe(true);
    }
  });
});

describe('brand manifest', () => {
  it('committed brand manifest is fresh', () => {
    expect(JSON.parse(readFileSync(CMS_BRAND_MANIFEST, 'utf8'))).toEqual(brands);
  });

  it('every brand preview is what the site draws', () => {
    const committed = JSON.parse(readFileSync(CMS_BRAND_MANIFEST, 'utf8')) as IconManifest;
    const fallback = render('__not_an_icon__');
    for (const icon of committed.icons) {
      expect(isValidIconName(icon.name), icon.name).toBe(true);
      expect(icon.source, icon.name).toBe('simple-icons');
      expect(icon.svg, icon.name).toBe(render(icon.name));
      expect(icon.svg, icon.name).not.toBe(fallback);
    }
  });

  it("brand names don't overlap the main list", () => {
    const main = new Set(manifest.icons.map((icon) => icon.name));
    for (const icon of brands.icons) expect(main.has(icon.name), icon.name).toBe(false);
  });

  it("SiGithub is a brand with tags ['github']", () => {
    const github = brands.icons.find((icon) => icon.name === 'SiGithub');
    expect(github).toMatchObject({ source: 'simple-icons', style: 'regular', group: 'SiGithub' });
    expect(github?.tags).toEqual(['github']);
  });

  it('sorts by name and has at least 3,000 brands', () => {
    const names = brands.icons.map((icon) => icon.name);
    expect(names).toEqual([...names].sort());
    expect(brands.icons.length).toBeGreaterThanOrEqual(3000);
  });
});

describe('kebabToPascal', () => {
  it('converts kebab-case', () => {
    expect(kebabToPascal('a-arrow-down')).toBe('AArrowDown');
    expect(kebabToPascal('heart')).toBe('Heart');
  });
});
