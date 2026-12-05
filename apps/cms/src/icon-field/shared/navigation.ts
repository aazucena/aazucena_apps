import { kebabToPascal } from './legacy';

// The navigation plugin keeps its extra fields in a JSON column (`additionalFields`), outside the
// icon custom field, so its icon gets its own check.

const KEBAB = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * An empty value, a name from either list, or a legacy kebab name (`clock-circle`) whose
 * `kebabToPascal` is in the lists. The kebab names stay accepted because production holds them
 * until the migration runs, and the plugin re-saves every item of the tree on each save.
 */
export function isAcceptedNavigationIcon(value: unknown, names: ReadonlySet<string>): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'string') return false;
  const text = value.trim();
  if (text === '' || names.has(text)) return true;
  return KEBAB.test(text) && names.has(kebabToPascal(text));
}

function parseFields(fields: unknown): Record<string, unknown> | undefined {
  let value = fields;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

/**
 * The refused `icon` of a navigation item's `additionalFields` (an object, or its JSON string),
 * as text for the error message; undefined when there is none or it is accepted.
 */
export function findNavigationIconViolation(
  fields: unknown,
  names: ReadonlySet<string>
): string | undefined {
  const icon = parseFields(fields)?.icon;
  if (isAcceptedNavigationIcon(icon, names)) return undefined;
  return typeof icon === 'string' ? icon : JSON.stringify(icon);
}
