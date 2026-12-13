import { describe, expect, it } from 'vitest';
import { FAILING_IMPACTS, WCAG_TAGS, isFailing } from '../a11y';
import { CI_VIEWPORTS, VIEWPORTS, toStorybookViewports } from '../viewports';

describe('viewports', () => {
  const entries = Object.entries(VIEWPORTS);

  it('has eight viewports sorted by width', () => {
    expect(entries).toHaveLength(8);
    const widths = entries.map(([, v]) => v.width);
    expect(widths).toEqual([...widths].sort((a, b) => a - b));
  });

  it('spans 320x568 to 1920x1080', () => {
    expect(entries[0]?.[1]).toMatchObject({ width: 320, height: 568 });
    expect(entries.at(-1)?.[1]).toMatchObject({ width: 1920, height: 1080 });
  });

  it('gives every viewport a label', () => {
    for (const [, v] of entries) expect(v.label.length).toBeGreaterThan(0);
  });

  it('CI viewports exist', () => {
    expect(CI_VIEWPORTS).toEqual(['phone', 'tablet', 'laptop']);
    for (const name of CI_VIEWPORTS) expect(VIEWPORTS[name]).toBeDefined();
  });

  it('converts to Storybook pixel strings', () => {
    const sb = toStorybookViewports();
    expect(Object.keys(sb)).toEqual(Object.keys(VIEWPORTS));
    expect(sb.phone).toEqual({
      name: VIEWPORTS.phone.label,
      styles: { width: '390px', height: '844px' },
    });
  });
});

describe('a11y', () => {
  it('lists WCAG tags', () => {
    expect(WCAG_TAGS).toContain('wcag2aa');
    expect(WCAG_TAGS).toContain('wcag22aa');
  });

  it('fails only serious and critical impacts', () => {
    expect(FAILING_IMPACTS).toEqual(['serious', 'critical']);
    expect(isFailing('serious')).toBe(true);
    expect(isFailing('critical')).toBe(true);
    expect(isFailing('moderate')).toBe(false);
    expect(isFailing(null)).toBe(false);
    expect(isFailing(undefined)).toBe(false);
  });
});
