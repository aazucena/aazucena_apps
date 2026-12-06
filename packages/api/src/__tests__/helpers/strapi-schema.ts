import { readFileSync } from 'node:fs';
import { z } from 'zod';

export interface StrapiAttribute {
  type: string;
  component?: string;
  repeatable?: boolean;
  customField?: string;
}

/** Fields Strapi adds to every entry; a validator may require them without the schema listing them. */
export const STRAPI_OWN_FIELDS = [
  'id',
  'documentId',
  'createdAt',
  'updatedAt',
  'publishedAt',
  'locale',
];

/** What a Zod schema produces after its wrappers are removed. `any` accepts every Strapi type. */
export type ZodKind = 'string' | 'number' | 'boolean' | 'array' | 'object' | 'any';

interface ZodDef {
  type: string;
  innerType?: z.ZodType;
  in?: z.ZodType;
  getter?: () => z.ZodType;
  options?: z.ZodType[];
  values?: unknown[];
  entries?: unknown;
}

const defOf = (schema: z.ZodType): ZodDef =>
  (schema as unknown as { _zod: { def: ZodDef } })._zod.def;

/**
 * Kinds of an enum's values. A native numeric enum also holds reverse entries (`1: 'Low'`),
 * which Zod does not accept as values, so they are skipped.
 */
function enumKinds(entries: Record<string, string | number>): Set<ZodKind> {
  const kinds = new Set<ZodKind>();
  for (const [key, value] of Object.entries(entries)) {
    if (
      typeof value === 'string' &&
      entries[value] !== undefined &&
      String(entries[value]) === key
    ) {
      continue;
    }
    kinds.add(typeof value === 'number' ? 'number' : 'string');
  }
  return kinds.size ? kinds : new Set<ZodKind>(['string']);
}

/**
 * Kinds a Zod 4 schema can produce, read from `_zod.def.type`.
 * Optional, nullable, default, readonly and catch wrap `innerType`; a pipe (transform, preprocess)
 * is read through its input side; lazy resolves its getter; a union collects its options.
 */
export function zodKinds(schema: z.ZodType, seen = new Set<z.ZodType>()): Set<ZodKind> {
  if (seen.has(schema)) return new Set<ZodKind>(['any']);
  seen.add(schema);
  const def = defOf(schema);
  switch (def.type) {
    case 'optional':
    case 'nullable':
    case 'default':
    case 'prefault':
    case 'readonly':
    case 'catch':
    case 'nonoptional':
      return zodKinds(def.innerType as z.ZodType, seen);
    case 'pipe':
      return zodKinds(def.in as z.ZodType, seen);
    case 'lazy':
      return zodKinds((def.getter as () => z.ZodType)(), seen);
    case 'union':
      return new Set((def.options ?? []).flatMap((o) => [...zodKinds(o, seen)]));
    case 'enum':
      return enumKinds(def.entries as Record<string, string | number>);
    case 'string':
    case 'date':
    case 'template_literal':
      return new Set<ZodKind>(['string']);
    case 'number':
      return new Set<ZodKind>(['number']);
    case 'boolean':
      return new Set<ZodKind>(['boolean']);
    case 'array':
    case 'tuple':
      return new Set<ZodKind>(['array']);
    case 'object':
    case 'record':
      return new Set<ZodKind>(['object']);
    case 'literal':
      return new Set<ZodKind>([
        (typeof (def.values ?? [])[0] === 'number'
          ? 'number'
          : typeof (def.values ?? [])[0] === 'boolean'
            ? 'boolean'
            : 'string') as ZodKind,
      ]);
    default:
      return new Set<ZodKind>(['any']);
  }
}

/** The keys of an object schema whose value rejects `undefined`. */
export function requiredFields(schema: z.ZodObject): string[] {
  return Object.entries(schema.shape as Record<string, z.ZodType>)
    .filter(([, field]) => !field.safeParse(undefined).success)
    .map(([key]) => key);
}

/** The attributes of a Strapi content type or component JSON file. */
export function readStrapiAttributes(schemaJsonPath: string): Record<string, StrapiAttribute> {
  const parsed: unknown = JSON.parse(readFileSync(schemaJsonPath, 'utf8'));
  const attributes = (parsed as { attributes?: Record<string, StrapiAttribute> }).attributes;
  if (!attributes) throw new Error(`${schemaJsonPath} has no attributes`);
  return attributes;
}

const STRING_TYPES = new Set([
  'string',
  'text',
  'richtext',
  'email',
  'uid',
  'enumeration',
  'password',
  'datetime',
  'date',
  'time',
]);
const NUMBER_TYPES = new Set(['integer', 'biginteger', 'decimal', 'float']);

/** Zod kinds a Strapi attribute can be read as. */
export function compatibleKinds(attr: StrapiAttribute): ZodKind[] {
  if (STRING_TYPES.has(attr.type)) return ['string'];
  if (NUMBER_TYPES.has(attr.type)) return ['number'];
  if (attr.type === 'boolean') return ['boolean'];
  if (attr.type === 'blocks') return ['array'];
  if (attr.type === 'relation' || attr.type === 'component' || attr.type === 'media') {
    return ['array', 'object'];
  }
  if (attr.type === 'customField') {
    return attr.customField === 'global::icon' ? ['string'] : ['string', 'array', 'object'];
  }
  // json, dynamiczone and anything unknown can hold any value
  return ['string', 'number', 'boolean', 'array', 'object'];
}

/**
 * Problems between a validator's required fields and a Strapi schema, as
 * `"<field>: missing"` or `"<field>: zod <kind> vs strapi <type>"`.
 * `strapiDefaults` lists keys Strapi adds itself.
 */
export function checkContract(
  zod: z.ZodObject,
  attrs: Record<string, StrapiAttribute>,
  strapiDefaults: string[],
): string[] {
  const shape = zod.shape as Record<string, z.ZodType>;
  const problems: string[] = [];
  for (const field of requiredFields(zod)) {
    if (strapiDefaults.includes(field)) continue;
    const attr = attrs[field];
    if (!attr) {
      problems.push(`${field}: missing`);
      continue;
    }
    const kinds = zodKinds(shape[field] as z.ZodType);
    if (kinds.has('any')) continue;
    const allowed = compatibleKinds(attr);
    if (![...kinds].some((k) => allowed.includes(k))) {
      problems.push(`${field}: zod ${[...kinds].join('|')} vs strapi ${attr.type}`);
    }
  }
  return problems;
}
