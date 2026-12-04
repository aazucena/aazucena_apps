import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as MynaIcons from '@mynaui/icons-react';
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
  const icons: IconEntry[] = [...offered].sort().map((name) => {
    const component = getIconComponent(name);
    const base = name.endsWith('Solid') ? name.slice(0, -'Solid'.length) : name;
    const paired = base !== name && offered.has(base);
    return {
      name,
      group: paired ? base : name,
      source: component === mynaExports[name] ? 'mynaui' : 'custom',
      style: paired ? 'solid' : 'regular',
      tags: tagsByName.get(name) ?? nameWords(name),
      svg: renderToStaticMarkup(createElement(component)),
    };
  });

  return {
    version: {
      mynaui: readJson<{ version: string }>(
        resolve(NODE_MODULES, '@mynaui/icons-react/package.json'),
      ).version,
      simpleIcons: readJson<{ version: string }>(
        resolve(NODE_MODULES, '@icons-pack/react-simple-icons/package.json'),
      ).version,
    },
    icons,
  };
}
