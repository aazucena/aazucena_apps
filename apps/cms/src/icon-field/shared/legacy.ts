import type { IconManifest } from './types';

// Matches values stored by strapi-plugin-icons-field (SVG markup or `{ name, family }` objects)
// and the navigation plugin's kebab-case names to the bare names the icon field stores.

/**
 * Copy of `kebabToPascal` in packages/icons/src/names.ts (the CMS installs standalone and cannot
 * import workspace packages): `a-arrow-down` becomes `AArrowDown`.
 */
export function kebabToPascal(kebab: string): string {
  return kebab
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

const PATH_D = /<path\b[^>]*?\sd\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** The `d` attribute of every `path`, in order, joined with `|`. Other markup is ignored. */
export function pathKey(svg: string): string {
  return Array.from(svg.matchAll(PATH_D), (match) => (match[1] ?? match[2] ?? '').trim()).join('|');
}

const SOURCE_ORDER: Record<string, number> = { mynaui: 0, custom: 1, 'simple-icons': 2 };

/**
 * pathKey → name for every manifest drawing. Mynaui drawings win over custom ones that share the
 * same paths; drawings with no `path` are left out (their key would be empty).
 */
export function buildLegacyIndex(manifest: IconManifest): Map<string, string> {
  const index = new Map<string, string>();
  const entries = [...manifest.icons].sort(
    (a, b) => (SOURCE_ORDER[a.source] ?? 3) - (SOURCE_ORDER[b.source] ?? 3)
  );
  for (const entry of entries) {
    const key = pathKey(entry.svg);
    if (key && !index.has(key)) index.set(key, entry.name);
  }
  return index;
}

export type LegacyMatch =
  { kind: 'empty' } | { kind: 'name'; name: string } | { kind: 'unmatched' };

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function parseObject(value: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(value);
    return isObject(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

const withStyle = (name: string, solid: boolean): string =>
  solid && !name.endsWith('Solid') ? `${name}Solid` : name;

function matchNameObject(value: Record<string, unknown>, names: ReadonlySet<string>): LegacyMatch {
  if (typeof value.name !== 'string' || value.name === '') return { kind: 'unmatched' };
  const solid = value.family === 'solid';
  for (const candidate of [value.name, kebabToPascal(value.name)]) {
    const name = withStyle(candidate, solid);
    if (names.has(name)) return { kind: 'name', name };
  }
  return { kind: 'unmatched' };
}

/**
 * Order: null or `''` → empty; a name in `names` → itself; an `<svg` string → index lookup; a
 * `{ name, family }` object (or its JSON string) → `name`, then `kebabToPascal(name)`, with `Solid`
 * appended for the solid family; a kebab-case string → `kebabToPascal`. A result must be in
 * `names`; anything else is unmatched.
 */
export function matchLegacyValue(
  value: unknown,
  index: Map<string, string>,
  names: ReadonlySet<string>
): LegacyMatch {
  if (value === null || value === undefined || value === '') return { kind: 'empty' };
  if (isObject(value)) return matchNameObject(value, names);
  if (typeof value !== 'string') return { kind: 'unmatched' };

  const text = value.trim();
  if (text === '') return { kind: 'empty' };
  if (names.has(text)) return { kind: 'name', name: text };

  if (text.startsWith('<svg')) {
    const key = pathKey(text);
    const name = key ? index.get(key) : undefined;
    return name && names.has(name) ? { kind: 'name', name } : { kind: 'unmatched' };
  }

  if (text.startsWith('{')) {
    const object = parseObject(text);
    return object ? matchNameObject(object, names) : { kind: 'unmatched' };
  }

  if (KEBAB.test(text)) {
    const name = kebabToPascal(text);
    if (names.has(name)) return { kind: 'name', name };
  }
  return { kind: 'unmatched' };
}

export type MigrationPlan = {
  updates: { id: number; name: string }[];
  unmatched: { id: number; preview: string }[];
  unchanged: number;
};

const PREVIEW_LENGTH = 120;

function preview(value: unknown): string {
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  return text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH - 1)}…` : text;
}

/**
 * Plans one attribute's rows. Every row is planned whatever its publish state or locale; a value
 * that is empty or already the matched name counts as unchanged.
 */
export function planMigration(
  rows: { id: number; value: unknown }[],
  index: Map<string, string>,
  names: ReadonlySet<string>
): MigrationPlan {
  const plan: MigrationPlan = { updates: [], unmatched: [], unchanged: 0 };
  for (const row of rows) {
    const match = matchLegacyValue(row.value, index, names);
    if (match.kind === 'empty' || (match.kind === 'name' && match.name === row.value)) {
      plan.unchanged += 1;
    } else if (match.kind === 'name') {
      plan.updates.push({ id: row.id, name: match.name });
    } else {
      plan.unmatched.push({ id: row.id, preview: preview(row.value) });
    }
  }
  return plan;
}
