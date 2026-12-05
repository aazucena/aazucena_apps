import { describe, expect, it } from 'vitest';
import { getManifest, iconNames } from '../manifest';
import {
  buildLegacyIndex,
  kebabToPascal,
  matchLegacyValue,
  pathKey,
  planMigration,
} from '../legacy';

// Fixtures are manifest drawings written the way strapi-plugin-icons-field stored them: the old
// plugin's attribute order and self-closing paths, so only the path data is shared.
const regularSvg =
  '<svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg"><path d="M7.75 3.5C5.127 3.5 3 5.76 3 8.547 3 14.125 12 20.5 12 20.5s9-6.375 9-11.953C21 5.094 18.873 3.5 16.25 3.5c-1.86 0-3.47 1.136-4.25 2.79-.78-1.654-2.39-2.79-4.25-2.79"/></svg>';
const solidSvg =
  '<svg width="24" height="24" fill="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M11.566 21.112 12 20.5za.75.75 0 0 0 .867 0L12 20.5l.434.612.008-.006.021-.015.08-.058q.104-.075.295-.219a38.5 38.5 0 0 0 4.197-3.674c1.148-1.168 2.315-2.533 3.199-3.981.88-1.44 1.516-3.024 1.516-4.612 0-1.885-.585-3.358-1.62-4.358-1.03-.994-2.42-1.439-3.88-1.439-1.725 0-3.248.833-4.25 2.117C10.998 3.583 9.474 2.75 7.75 2.75c-3.08 0-5.5 2.639-5.5 5.797 0 1.588.637 3.171 1.516 4.612.884 1.448 2.051 2.813 3.199 3.982a38.5 38.5 0 0 0 4.492 3.892l.08.058.021.015z"/></svg>';
const customSvg =
  '<svg width="24" height="24" fill="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M11.351 2.715c-2.7 0-4.986.025-6.83.26C2.078 3.285 0 5.154 0 8.61c0 3.506.182 6.13 1.585 8.493 1.584 2.701 4.233 4.182 7.662 4.182h.83c4.209 0 6.494-2.234 7.637-4a9.5 9.5 0 0 0 1.091-2.338C21.792 14.688 24 12.22 24 9.208v-.415c0-3.247-2.13-5.507-5.792-5.87-1.558-.156-2.65-.208-6.857-.208m0 1.947c4.208 0 5.09.052 6.571.182 2.624.311 4.13 1.584 4.13 4v.39c0 2.156-1.792 3.844-3.87 3.844h-.935l-.156.649c-.208 1.013-.597 1.818-1.039 2.546-.909 1.428-2.545 3.064-5.922 3.064h-.805c-2.571 0-4.831-.883-6.078-3.195-1.09-2-1.298-4.155-1.298-7.506 0-2.181.857-3.402 3.012-3.714 1.533-.233 3.559-.26 6.39-.26m6.547 2.287c-.416 0-.65.234-.65.546v2.935c0 .311.234.545.65.545 1.324 0 2.051-.754 2.051-2s-.727-2.026-2.052-2.026m-10.39.182c-1.818 0-3.013 1.48-3.013 3.142 0 1.533.858 2.857 1.949 3.897.727.701 1.87 1.429 2.649 1.896a1.47 1.47 0 0 0 1.507 0c.78-.467 1.922-1.195 2.623-1.896 1.117-1.039 1.974-2.364 1.974-3.897 0-1.662-1.247-3.142-3.039-3.142-1.065 0-1.792.545-2.338 1.298-.493-.753-1.246-1.298-2.312-1.298"/></svg>';
const unknownSvg =
  '<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path d="M1 1h22v22H1z"/></svg>';

const index = buildLegacyIndex(getManifest());

describe('kebabToPascal', () => {
  it('converts kebab-case keys to export names', () => {
    expect(kebabToPascal('clock-circle')).toBe('ClockCircle');
    expect(kebabToPascal('a-arrow-down')).toBe('AArrowDown');
  });
});

describe('pathKey', () => {
  it('joins the d attribute of every path in order and ignores other markup', () => {
    expect(
      pathKey(
        '<svg a="1"><title>x</title><path d="M1 1"/><circle r="2"/><path fill="red" d="M2 2"></path></svg>'
      )
    ).toBe('M1 1|M2 2');
  });
});

describe('matchLegacyValue', () => {
  it('matches a regular svg', () => {
    expect(matchLegacyValue(regularSvg, index, iconNames)).toEqual({ kind: 'name', name: 'Heart' });
  });

  it('matches a solid svg to its Solid name', () => {
    expect(matchLegacyValue(solidSvg, index, iconNames)).toEqual({
      kind: 'name',
      name: 'HeartSolid',
    });
  });

  it('matches a custom svg', () => {
    expect(matchLegacyValue(customSvg, index, iconNames)).toEqual({ kind: 'name', name: 'Kofi' });
  });

  it('leaves an unknown svg unmatched', () => {
    expect(matchLegacyValue(unknownSvg, index, iconNames)).toEqual({ kind: 'unmatched' });
  });

  it('maps a name/family object', () => {
    expect(matchLegacyValue({ name: 'heart', family: 'solid' }, index, iconNames)).toEqual({
      kind: 'name',
      name: 'HeartSolid',
    });
    expect(matchLegacyValue({ name: 'clock-circle', family: 'regular' }, index, iconNames)).toEqual(
      {
        kind: 'name',
        name: 'ClockCircle',
      }
    );
    expect(matchLegacyValue({ name: 'Kofi' }, index, iconNames)).toEqual({
      kind: 'name',
      name: 'Kofi',
    });
    // A text column hands an object back as its JSON string.
    expect(matchLegacyValue('{"name":"heart","family":"solid"}', index, iconNames)).toEqual({
      kind: 'name',
      name: 'HeartSolid',
    });
    expect(matchLegacyValue({ name: 'no-such-icon' }, index, iconNames)).toEqual({
      kind: 'unmatched',
    });
  });

  it('maps navigation kebab names', () => {
    expect(matchLegacyValue('briefcase', index, iconNames)).toEqual({
      kind: 'name',
      name: 'Briefcase',
    });
    expect(matchLegacyValue('clock-circle', index, iconNames)).toEqual({
      kind: 'name',
      name: 'ClockCircle',
    });
    expect(matchLegacyValue('file-text', index, iconNames)).toEqual({
      kind: 'name',
      name: 'FileText',
    });
    expect(matchLegacyValue('not-an-icon-name', index, iconNames)).toEqual({ kind: 'unmatched' });
  });

  it('keeps a stored manifest name unchanged', () => {
    expect(matchLegacyValue('HeartSolid', index, iconNames)).toEqual({
      kind: 'name',
      name: 'HeartSolid',
    });
    expect(matchLegacyValue('SiGithub', index, iconNames)).toEqual({
      kind: 'name',
      name: 'SiGithub',
    });
    expect(planMigration([{ id: 1, value: 'Heart' }], index, iconNames)).toEqual({
      updates: [],
      unmatched: [],
      unchanged: 1,
    });
  });

  it('treats null and the empty string as empty', () => {
    expect(matchLegacyValue(null, index, iconNames)).toEqual({ kind: 'empty' });
    expect(matchLegacyValue('', index, iconNames)).toEqual({ kind: 'empty' });
  });
});

describe('planMigration', () => {
  it('plans every row regardless of publish state', () => {
    const rows = [
      { id: 1, value: regularSvg, publishedAt: null },
      { id: 2, value: regularSvg, publishedAt: '2026-12-01T00:00:00.000Z' },
    ];
    expect(planMigration(rows, index, iconNames).updates).toEqual([
      { id: 1, name: 'Heart' },
      { id: 2, name: 'Heart' },
    ]);
  });

  it('reports unmatched rows with a preview and counts empty rows as unchanged', () => {
    const plan = planMigration(
      [
        { id: 1, value: unknownSvg },
        { id: 2, value: null },
        { id: 3, value: '' },
      ],
      index,
      iconNames
    );
    expect(plan.updates).toEqual([]);
    expect(plan.unchanged).toBe(2);
    expect(plan.unmatched).toHaveLength(1);
    expect(plan.unmatched[0]?.id).toBe(1);
    expect(plan.unmatched[0]?.preview.startsWith('<svg')).toBe(true);
    expect(plan.unmatched[0]!.preview.length).toBeLessThanOrEqual(120);
  });
});
