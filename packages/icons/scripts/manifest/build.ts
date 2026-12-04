import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as MynaIcons from '@mynaui/icons-react';
import * as SimpleIcons from '@icons-pack/react-simple-icons';
import * as CustomIcons from '../../src/custom/index';
import { kebabToPascal } from '../../src/names';
import { getIconComponent, ICON_ALIAS_NAMES } from '../../src/registry';
import type { IconEntry, IconManifest } from './types';

const PACKAGE_ROOT = resolve(import.meta.dirname, '../..');
const NODE_MODULES = resolve(PACKAGE_ROOT, 'node_modules');

type Meta = Record<string, { tags: string[] }>;

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T;
}

function isComponent(value: unknown): boolean {
  return typeof value === 'function' || (typeof value === 'object' && value !== null);
}

/** `ClickHouse` becomes `['click', 'house']`; digits stay their own word. */
function nameWords(name: string): string[] {
  const words = name.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+/g) ?? [name];
  return words.map((word) => word.toLowerCase());
}

function readVersions(): IconManifest['version'] {
  return {
    mynaui: readJson<{ version: string }>(resolve(NODE_MODULES, '@mynaui/icons-react/package.json'))
      .version,
    simpleIcons: readJson<{ version: string }>(
      resolve(NODE_MODULES, '@icons-pack/react-simple-icons/package.json'),
    ).version,
  };
}

/** Every SimpleIcons brand logo the resolver draws, as a separate list from `buildManifest`. */
export function buildBrandManifest(): IconManifest {
  const exports = SimpleIcons as Record<string, unknown>;
  const names = Object.keys(exports)
    .filter(
      (name) => /^Si[A-Z0-9]/.test(name) && !name.endsWith('Hex') && isComponent(exports[name]),
    )
    // Keep only names the resolver draws from SimpleIcons (an alias or custom icon could shadow one).
    .filter((name) => getIconComponent(name) === exports[name])
    .sort();

  const icons: IconEntry[] = names.map((name) => ({
    name,
    group: name,
    source: 'simple-icons',
    style: 'regular',
    tags: nameWords(name.slice(2)),
    svg: renderToStaticMarkup(createElement(getIconComponent(name))),
  }));

  return { version: readVersions(), icons };
}

export function buildManifest(): IconManifest {
  const meta = readJson<Meta>(resolve(NODE_MODULES, '@mynaui/icons/meta.json'));
  const tagsByName = new Map<string, string[]>();
  const offered = new Set<string>();

  for (const [key, value] of Object.entries(meta)) {
    const pascal = kebabToPascal(key);
    tagsByName.set(pascal, value.tags);
    tagsByName.set(`${pascal}Solid`, value.tags);
    offered.add(pascal);
    offered.add(`${pascal}Solid`);
  }
  for (const [name, value] of Object.entries(CustomIcons)) {
    if (isComponent(value)) offered.add(name);
  }
  for (const name of ICON_ALIAS_NAMES) offered.add(name);

  const mynaExports = MynaIcons as Record<string, unknown>;
  const names = [...offered].sort();
  const resolved = new Map(
    names.map((name) => {
      const component = getIconComponent(name);
      const source: IconEntry['source'] = component === mynaExports[name] ? 'mynaui' : 'custom';
      return [name, { component, source }] as const;
    }),
  );

  const icons: IconEntry[] = names.map((name) => {
    const { component, source } = resolved.get(name)!;
    const base = name.endsWith('Solid') ? name.slice(0, -'Solid'.length) : name;
    const hasBase = base !== name && offered.has(base);
    // A solid joins its base only when both draw from the same source, so the
    // Regular/Solid switch never jumps between two different shapes.
    const paired = hasBase && resolved.get(base)!.source === source;
    return {
      name,
      group: paired ? base : name,
      source,
      style: hasBase ? 'solid' : 'regular',
      // meta.json describes mynaui drawings only; custom icons (and shadowed names) use their name.
      tags: (source === 'mynaui' ? tagsByName.get(name) : undefined) ?? nameWords(name),
      svg: renderToStaticMarkup(createElement(component)),
    };
  });

  return { version: readVersions(), icons };
}
