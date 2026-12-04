// Pure logic for the icon picker: grouping, search, stored-value states, keyboard moves.
// Type-only import, so no server code enters the admin bundle.
import type { IconEntry } from '../../icon-field/shared/types';

export type IconSource = IconEntry['source'];
export type IconStyle = IconEntry['style'];
export type SourceFilter = 'all' | IconSource;

/** One shape in the grid. A tile may have only `solid` (its regular name belongs to another source). */
export type IconTile = {
  group: string;
  source: IconSource;
  tags: string[];
  regular?: IconEntry;
  solid?: IconEntry;
};

export type StoredValueState =
  | { kind: 'empty' }
  | { kind: 'known'; name: string }
  | { kind: 'unknown'; raw: string }
  | { kind: 'legacy' };

export type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; icons: IconEntry[] };

/** Splits a PascalCase name into lowercase words: `ClickHouse` → `click`, `house`. */
export function splitWords(name: string): string[] {
  return (name.match(/[A-Z]+(?=[A-Z][a-z])|[A-Z]?[a-z]+|[A-Z]+|\d+/g) ?? []).map((w) =>
    w.toLowerCase()
  );
}

/** One tile per group, in manifest order; `Heart` and `HeartSolid` share the `Heart` tile. */
export function groupIcons(icons: IconEntry[]): IconTile[] {
  const byGroup = new Map<string, IconTile>();
  for (const icon of icons) {
    let tile = byGroup.get(icon.group);
    if (!tile) {
      tile = { group: icon.group, source: icon.source, tags: [] };
      byGroup.set(icon.group, tile);
    }
    if (icon.style === 'solid') tile.solid ??= icon;
    else tile.regular ??= icon;
    for (const tag of icon.tags) if (!tile.tags.includes(tag)) tile.tags.push(tag);
  }
  return [...byGroup.values()];
}

// Search text per tile, built once per tile object.
const haystacks = new WeakMap<IconTile, string>();

function haystackOf(tile: IconTile): string {
  let text = haystacks.get(tile);
  if (text === undefined) {
    text = [
      tile.group.toLowerCase(),
      ...splitWords(tile.group),
      ...tile.tags.map((t) => t.toLowerCase()),
    ].join(' ');
    haystacks.set(tile, text);
  }
  return text;
}

/**
 * Keeps the tiles of the chosen source whose group name, name words or tags contain every word of
 * the query (case-insensitive substrings). Exact name matches come first, then name prefixes.
 */
export function filterTiles(
  tiles: IconTile[],
  q: { query: string; source: SourceFilter }
): IconTile[] {
  const query = q.query.trim().toLowerCase();
  const tokens = query.split(/\s+/).filter(Boolean);
  const compact = tokens.join('');
  const bySource = q.source === 'all' ? tiles : tiles.filter((t) => t.source === q.source);
  if (tokens.length === 0) return bySource;

  const ranked: IconTile[][] = [[], [], []];
  for (const tile of bySource) {
    const text = haystackOf(tile);
    if (!tokens.every((token) => text.includes(token))) continue;
    const name = tile.group.toLowerCase();
    ranked[name === compact ? 0 : name.startsWith(compact) ? 1 : 2]!.push(tile);
  }
  return ranked.flat();
}

/** What the stored value is, so the picker never shows a blank for something it can't draw. */
export function describeStoredValue(value: unknown, names: ReadonlySet<string>): StoredValueState {
  if (value === null || value === undefined) return { kind: 'empty' };
  // Old plugin values: `{ name, family }` objects (sometimes serialised into the text column).
  if (typeof value === 'object') return { kind: 'legacy' };
  const raw = String(value);
  const trimmed = raw.trim();
  if (trimmed === '') return { kind: 'empty' };
  // Old plugin values: inline SVG markup.
  if (trimmed.startsWith('<') || trimmed.startsWith('{')) return { kind: 'legacy' };
  if (names.has(trimmed)) return { kind: 'known', name: trimmed };
  return { kind: 'unknown', raw };
}

/** Which panel to show for a list load: never an empty grid for a failed fetch. */
export function pickerView(load: LoadState): 'loading' | 'error' | 'grid' {
  if (load.status === 'loading') return 'loading';
  if (load.status === 'error') return 'error';
  return 'grid';
}

export type ListView = ReturnType<typeof pickerView>;

/**
 * - `checking`: a list that could hold the name is still loading;
 * - `unverified`: a list that could hold the name failed to load, so the picker can't tell.
 */
export type SummaryState = StoredValueState['kind'] | 'checking' | 'unverified';

/**
 * What the summary line says about the stored value. A name missing from the loaded lists is only
 * `unknown` once every list that could hold it has loaded: the main list, then the brand list
 * (brand names such as `SiGithub` are only there). A failed load makes it `unverified`, never `unknown`.
 */
export function summaryState(
  value: unknown,
  lists: { mainView: ListView; brandView: ListView | null; names: ReadonlySet<string> }
): SummaryState {
  const stored = describeStoredValue(value, lists.names);
  if (stored.kind !== 'unknown') return stored.kind;
  if (lists.mainView === 'error') return 'unverified';
  if (lists.mainView === 'loading') return 'checking';
  if (lists.brandView === 'error') return 'unverified';
  if (lists.brandView === 'grid') return 'unknown';
  return 'checking';
}

/** The name to store for a tile: the solid name when asked and available, else the regular one. */
export function nameFor(tile: IconTile, style: IconStyle): string {
  if (style === 'solid' && tile.solid) return tile.solid.name;
  return (tile.regular ?? tile.solid)!.name;
}

/** The entry to draw for a tile in the chosen style (same fallback as `nameFor`). */
export function entryFor(tile: IconTile, style: IconStyle): IconEntry {
  if (style === 'solid' && tile.solid) return tile.solid;
  return (tile.regular ?? tile.solid)!;
}

/**
 * The option a key moves to in a grid of `count` options laid out `columns` wide, or `null` when
 * the key is not a move. Moves stop at the edges.
 */
export function nextIndex(
  current: number,
  key: string,
  count: number,
  columns: number
): number | null {
  if (count === 0) return null;
  const last = count - 1;
  const cols = Math.max(1, columns);
  if (current < 0 || current > last) {
    return ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home'].includes(key)
      ? 0
      : key === 'End'
        ? last
        : null;
  }
  switch (key) {
    case 'ArrowRight':
      return Math.min(current + 1, last);
    case 'ArrowLeft':
      return Math.max(current - 1, 0);
    case 'ArrowDown':
      return current + cols <= last ? current + cols : current;
    case 'ArrowUp':
      return current - cols >= 0 ? current - cols : current;
    case 'Home':
      return 0;
    case 'End':
      return last;
    default:
      return null;
  }
}
