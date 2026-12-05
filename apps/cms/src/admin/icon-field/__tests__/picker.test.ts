import { describe, expect, it } from 'vitest';
import type { IconEntry } from '../../../icon-field/shared/types';
import {
  describeStoredValue,
  filterTiles,
  groupIcons,
  nameFor,
  nextIndex,
  pickerView,
  splitWords,
  summaryState,
} from '../picker';

function entry(partial: Partial<IconEntry> & Pick<IconEntry, 'name'>): IconEntry {
  return {
    group: partial.name,
    source: 'mynaui',
    style: 'regular',
    tags: [],
    svg: `<svg><title>${partial.name}</title></svg>`,
    ...partial,
  };
}

const heart = entry({ name: 'Heart', tags: ['love', 'like'] });
const heartSolid = entry({
  name: 'HeartSolid',
  group: 'Heart',
  style: 'solid',
  tags: ['love', 'like'],
});
const star = entry({ name: 'Star', tags: ['favorite'] });
const clickHouse = entry({ name: 'ClickHouse', source: 'custom' });
const downloadSolid = entry({ name: 'DownloadSolid', style: 'solid' });
const kofi = entry({ name: 'SiKofi', source: 'simple-icons', tags: ['kofi'] });

const icons = [heart, heartSolid, star, clickHouse, downloadSolid, kofi];

describe('groupIcons', () => {
  it('groups Heart and HeartSolid into one tile', () => {
    const tiles = groupIcons(icons);
    const tile = tiles.find((t) => t.group === 'Heart');
    expect(tile?.regular?.name).toBe('Heart');
    expect(tile?.solid?.name).toBe('HeartSolid');
    expect(tiles.filter((t) => t.group === 'Heart')).toHaveLength(1);
    expect(tiles).toHaveLength(5);
  });

  it('keeps a solid-only group as a tile with only solid', () => {
    const tile = groupIcons(icons).find((t) => t.group === 'DownloadSolid');
    expect(tile?.regular).toBeUndefined();
    expect(tile?.solid?.name).toBe('DownloadSolid');
  });
});

describe('filterTiles', () => {
  const tiles = groupIcons(icons);
  const groups = (query: string, source: Parameters<typeof filterTiles>[1]['source'] = 'all') =>
    filterTiles(tiles, { query, source }).map((t) => t.group);

  it('search matches tags', () => {
    expect(groups('love')).toEqual(['Heart']);
  });

  it('search matches name words', () => {
    expect(groups('click house')).toEqual(['ClickHouse']);
    expect(groups('CLICKHOUSE')).toEqual(['ClickHouse']);
  });

  it('source filter keeps custom only', () => {
    expect(groups('', 'custom')).toEqual(['ClickHouse']);
  });

  it('source filter keeps brands only', () => {
    expect(groups('', 'simple-icons')).toEqual(['SiKofi']);
  });

  it('returns everything for an empty query under all', () => {
    expect(groups('   ')).toHaveLength(5);
  });

  it('ranks an exact name match first', () => {
    const many = groupIcons([entry({ name: 'HeartBroken', tags: ['heart'] }), heart]);
    expect(filterTiles(many, { query: 'heart', source: 'all' }).map((t) => t.group)).toEqual([
      'Heart',
      'HeartBroken',
    ]);
  });
});

describe('splitWords', () => {
  it('splits PascalCase, acronyms and digits', () => {
    expect(splitWords('ClickHouse')).toEqual(['click', 'house']);
    expect(splitWords('Si1001tracklists')).toEqual(['si', '1001', 'tracklists']);
    expect(splitWords('HTMLElement')).toEqual(['html', 'element']);
  });
});

describe('describeStoredValue', () => {
  const names = new Set(['Heart', 'HeartSolid']);

  it('describes an empty value as empty', () => {
    expect(describeStoredValue(null, names)).toEqual({ kind: 'empty' });
    expect(describeStoredValue(undefined, names)).toEqual({ kind: 'empty' });
    expect(describeStoredValue('  ', names)).toEqual({ kind: 'empty' });
  });

  it('describes an svg string as legacy', () => {
    expect(describeStoredValue('<svg viewBox="0 0 24 24"></svg>', names)).toEqual({
      kind: 'legacy',
    });
    expect(describeStoredValue('  <SVG></SVG>', names)).toEqual({ kind: 'legacy' });
  });

  it('describes a { name, family } object as legacy', () => {
    expect(describeStoredValue({ name: 'heart', family: 'mynaui' }, names)).toEqual({
      kind: 'legacy',
    });
    expect(describeStoredValue('{"name":"heart","family":"mynaui"}', names)).toEqual({
      kind: 'legacy',
    });
  });

  it('an unknown name as unknown with the raw value', () => {
    expect(describeStoredValue('Hart', names)).toEqual({ kind: 'unknown', raw: 'Hart' });
  });

  it('a manifest name as known', () => {
    expect(describeStoredValue('HeartSolid', names)).toEqual({ kind: 'known', name: 'HeartSolid' });
  });
});

describe('pickerView', () => {
  it('returns loading while the list loads', () => {
    expect(pickerView({ status: 'loading' })).toBe('loading');
  });

  it('pickerView returns error state on failed load', () => {
    expect(pickerView({ status: 'error', message: 'Network error' })).toBe('error');
  });

  it('returns grid once the list is ready', () => {
    expect(pickerView({ status: 'ready', icons })).toBe('grid');
  });
});

describe('nameFor', () => {
  const tiles = groupIcons(icons);
  const tile = (group: string) => tiles.find((t) => t.group === group)!;

  it('returns the solid name when asked and available', () => {
    expect(nameFor(tile('Heart'), 'solid')).toBe('HeartSolid');
    expect(nameFor(tile('Heart'), 'regular')).toBe('Heart');
  });

  it('nameFor falls back to regular when there is no solid', () => {
    expect(nameFor(tile('Star'), 'solid')).toBe('Star');
  });

  it('returns the solid name for a solid-only tile in either style', () => {
    expect(nameFor(tile('DownloadSolid'), 'regular')).toBe('DownloadSolid');
    expect(nameFor(tile('DownloadSolid'), 'solid')).toBe('DownloadSolid');
  });
});

describe('nextIndex', () => {
  it('moves by one on left and right, clamped to the list', () => {
    expect(nextIndex(0, 'ArrowRight', 10, 4)).toBe(1);
    expect(nextIndex(0, 'ArrowLeft', 10, 4)).toBe(0);
    expect(nextIndex(9, 'ArrowRight', 10, 4)).toBe(9);
  });

  it('moves by a row on up and down', () => {
    expect(nextIndex(1, 'ArrowDown', 10, 4)).toBe(5);
    expect(nextIndex(8, 'ArrowDown', 10, 4)).toBe(8);
    expect(nextIndex(5, 'ArrowUp', 10, 4)).toBe(1);
    expect(nextIndex(2, 'ArrowUp', 10, 4)).toBe(2);
  });

  it('jumps to the ends on Home and End', () => {
    expect(nextIndex(5, 'Home', 10, 4)).toBe(0);
    expect(nextIndex(5, 'End', 10, 4)).toBe(9);
  });

  it('starts at the first option when nothing is active', () => {
    expect(nextIndex(-1, 'ArrowDown', 10, 4)).toBe(0);
  });

  it('returns null for keys it does not handle', () => {
    expect(nextIndex(2, 'a', 10, 4)).toBeNull();
  });
});

describe('summaryState', () => {
  const main = new Set(['Heart', 'HeartSolid']);
  const both = new Set(['Heart', 'HeartSolid', 'SiGithub']);

  it('a valid name with the main list failed is unverified, not unknown or checking', () => {
    expect(summaryState('Heart', { mainView: 'error', brandView: null, names: new Set() })).toBe(
      'unverified'
    );
  });

  it('a brand name with the brand list failed is unverified', () => {
    expect(summaryState('SiGithub', { mainView: 'grid', brandView: 'error', names: main })).toBe(
      'unverified'
    );
  });

  it('a brand name with the brand list loaded is known', () => {
    expect(summaryState('SiGithub', { mainView: 'grid', brandView: 'grid', names: both })).toBe(
      'known'
    );
  });

  it('an unknown name with both lists loaded is unknown', () => {
    expect(summaryState('Hart', { mainView: 'grid', brandView: 'grid', names: both })).toBe(
      'unknown'
    );
  });

  it('is checking while a list it needs is loading or not started', () => {
    expect(summaryState('Heart', { mainView: 'loading', brandView: null, names: new Set() })).toBe(
      'checking'
    );
    expect(summaryState('SiGithub', { mainView: 'grid', brandView: 'loading', names: main })).toBe(
      'checking'
    );
    expect(summaryState('SiGithub', { mainView: 'grid', brandView: null, names: main })).toBe(
      'checking'
    );
  });

  it('passes empty, legacy and known values through whatever the lists do', () => {
    expect(summaryState('', { mainView: 'error', brandView: null, names: new Set() })).toBe(
      'empty'
    );
    expect(
      summaryState('<svg></svg>', { mainView: 'error', brandView: null, names: new Set() })
    ).toBe('legacy');
    expect(summaryState('Heart', { mainView: 'grid', brandView: 'error', names: main })).toBe(
      'known'
    );
  });
});
