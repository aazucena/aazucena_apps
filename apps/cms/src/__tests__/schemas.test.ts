import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const srcDir = join(__dirname, '..');

function jsonFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return jsonFiles(path);
    return entry.endsWith('.json') ? [path] : [];
  });
}

// Content-type schemas and component schemas: every file the Content-Type Builder writes.
const schemaFiles = [
  ...jsonFiles(join(srcDir, 'api')).filter((path) => path.endsWith('schema.json')),
  ...jsonFiles(join(srcDir, 'components')),
];

type Attribute = { type?: string; customField?: string };

const iconAttributes = schemaFiles.flatMap((file) => {
  const schema = JSON.parse(readFileSync(file, 'utf8')) as {
    attributes?: Record<string, Attribute>;
  };
  return Object.entries(schema.attributes ?? {})
    .filter(([, attribute]) => /icon/i.test(attribute.customField ?? ''))
    .map(([name, attribute]) => ({ at: `${file.slice(srcDir.length + 1)}#${name}`, attribute }));
});

describe('schemas', () => {
  it('no schema uses plugin::icons-field.icon', () => {
    const offenders = schemaFiles.filter((file) =>
      readFileSync(file, 'utf8').includes('plugin::icons-field.icon')
    );
    expect(offenders).toEqual([]);
  });

  it('every icon attribute is customField global::icon of type customField', () => {
    expect(iconAttributes).toHaveLength(15);
    const wrong = iconAttributes
      .filter(
        ({ attribute }) =>
          attribute.customField !== 'global::icon' || attribute.type !== 'customField'
      )
      .map(({ at }) => at);
    expect(wrong).toEqual([]);
  });
});
