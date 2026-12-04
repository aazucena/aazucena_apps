/** The uid Strapi gives a custom field registered from the app (no plugin). */
export const ICON_FIELD_UID = 'global::icon';

/** Returns the schema of a content type or component, or undefined when the uid is unknown. */
export type SchemaLookup = (uid: string) => { attributes: Record<string, any> } | undefined;

type Item = Record<string, unknown>;

const isIconAttribute = (attribute: any): boolean => attribute?.customField === ICON_FIELD_UID;

const isObject = (value: unknown): value is Item =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => deepEqual(value, b[index]));
  }
  if (isObject(a) && isObject(b)) {
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => deepEqual(a[key], b[key]));
  }
  return false;
}

/** A text column can hand a stored object back as its JSON string, so compare both forms. */
function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function sameStoredValue(next: unknown, previous: unknown): boolean {
  if (deepEqual(next, previous)) return true;
  if (typeof previous === 'string' && isObject(next)) return deepEqual(next, parseJson(previous));
  if (typeof next === 'string' && isObject(previous)) return deepEqual(parseJson(next), previous);
  return false;
}

/**
 * The save rule: an empty value, a name from the manifest, or a value equal to the one already
 * stored (so legacy SVG strings and `{ name, family }` objects keep saving until they are re-picked).
 */
export function isAcceptedIconValue(
  next: unknown,
  previous: unknown,
  names: ReadonlySet<string>
): boolean {
  if (next === null || next === undefined || next === '') return true;
  if (typeof next === 'string' && names.has(next)) return true;
  return previous !== null && previous !== undefined && sameStoredValue(next, previous);
}

/** Whether a schema holds an icon attribute, directly or through its components and dynamic zones. */
function containsIcon(uid: string, getSchema: SchemaLookup, seen: Set<string>): boolean {
  if (seen.has(uid)) return false;
  const schema = getSchema(uid);
  if (!schema) return false;
  const visiting = new Set(seen).add(uid);
  return Object.values(schema.attributes).some((attribute: any) => {
    if (isIconAttribute(attribute)) return true;
    if (attribute?.type === 'component')
      return containsIcon(attribute.component, getSchema, visiting);
    if (attribute?.type === 'dynamiczone') {
      return (attribute.components ?? []).some((component: string) =>
        containsIcon(component, getSchema, visiting)
      );
    }
    return false;
  });
}

function populateFor(
  uid: string,
  getSchema: SchemaLookup,
  seen: Set<string>
): Record<string, unknown> {
  const schema = getSchema(uid);
  const populate: Record<string, unknown> = {};
  if (!schema) return populate;
  const visiting = new Set(seen).add(uid);

  // A component's own scalar fields come back with `true`; nested components need their own populate.
  const componentPopulate = (component: string): unknown => {
    const nested = populateFor(component, getSchema, visiting);
    return Object.keys(nested).length === 0 ? true : { populate: nested };
  };

  for (const [name, attribute] of Object.entries<any>(schema.attributes)) {
    if (attribute?.type === 'component' && containsIcon(attribute.component, getSchema, visiting)) {
      populate[name] = componentPopulate(attribute.component);
    } else if (attribute?.type === 'dynamiczone') {
      const on: Record<string, unknown> = {};
      for (const component of attribute.components ?? []) {
        if (containsIcon(component, getSchema, visiting))
          on[component] = componentPopulate(component);
      }
      if (Object.keys(on).length > 0) populate[name] = { on };
    }
  }
  return populate;
}

/**
 * The populate that loads every icon value of a document: only the components and dynamic zones
 * that transitively contain an icon attribute. `undefined` when the type has no icon attribute.
 */
export function buildIconPopulate(
  uid: string,
  getSchema: SchemaLookup
): Record<string, unknown> | undefined {
  if (!containsIcon(uid, getSchema, new Set())) return undefined;
  return populateFor(uid, getSchema, new Set());
}

const sameId = (a: unknown, b: unknown): boolean =>
  a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

/** The stored item a submitted item updates: matched by `id` (and `__component` in a dynamic zone). */
function previousItem(
  item: Item,
  previousItems: unknown,
  matchComponent: boolean
): Item | undefined {
  if (item.id === undefined || item.id === null || !Array.isArray(previousItems)) return undefined;
  return previousItems.find(
    (candidate): candidate is Item =>
      isObject(candidate) &&
      sameId(candidate.id, item.id) &&
      (!matchComponent || candidate.__component === item.__component)
  );
}

function collectViolations(
  next: Item,
  previous: Item | undefined,
  uid: string,
  getSchema: SchemaLookup,
  names: ReadonlySet<string>,
  path: string,
  out: string[]
): void {
  const schema = getSchema(uid);
  if (!schema) return;

  for (const [name, attribute] of Object.entries<any>(schema.attributes)) {
    // A partial update leaves out what it does not change.
    if (!(name in next) || next[name] === undefined) continue;
    const value = next[name];
    const at = `${path}${name}`;

    if (isIconAttribute(attribute)) {
      if (!isAcceptedIconValue(value, previous?.[name], names)) out.push(at);
    } else if (attribute?.type === 'component') {
      if (attribute.repeatable) {
        if (!Array.isArray(value)) continue;
        value.forEach((item, index) => {
          if (!isObject(item)) return;
          const before = previousItem(item, previous?.[name], false);
          collectViolations(
            item,
            before,
            attribute.component,
            getSchema,
            names,
            `${at}[${index}].`,
            out
          );
        });
      } else if (isObject(value)) {
        const stored = previous?.[name];
        const before = isObject(stored) && sameId(stored.id, value.id) ? stored : undefined;
        collectViolations(value, before, attribute.component, getSchema, names, `${at}.`, out);
      }
    } else if (attribute?.type === 'dynamiczone') {
      if (!Array.isArray(value)) continue;
      value.forEach((item, index) => {
        if (!isObject(item) || typeof item.__component !== 'string') return;
        const before = previousItem(item, previous?.[name], true);
        collectViolations(
          item,
          before,
          item.__component,
          getSchema,
          names,
          `${at}[${index}].`,
          out
        );
      });
    }
  }
}

/**
 * Every icon attribute path in `next` (for example `links[2].icon`) whose value the save rule
 * rejects. Repeatable items match their stored item by `id`, dynamic-zone items by `__component`
 * and `id`; an item without an `id` is new and has no stored value.
 */
export function findIconViolations(
  next: unknown,
  previous: unknown,
  uid: string,
  getSchema: SchemaLookup,
  names: ReadonlySet<string>
): string[] {
  const out: string[] = [];
  if (!isObject(next)) return out;
  collectViolations(
    next,
    isObject(previous) ? previous : undefined,
    uid,
    getSchema,
    names,
    '',
    out
  );
  return out;
}
