import { readFileSync } from 'node:fs';
import { devices } from '@playwright/test';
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

  it('every device name exists in Playwright with exactly our size', () => {
    const withDevice = entries.filter(([, v]) => 'device' in v);
    expect(withDevice.map(([k]) => k)).toEqual([
      'phone-small',
      'phone',
      'tablet',
      'tablet-landscape',
    ]);
    for (const [, v] of withDevice) {
      const device = devices[(v as { device: string }).device];
      expect(device).toBeDefined();
      expect(device?.viewport).toEqual({ width: v.width, height: v.height });
    }
  });

  it('laptop matches Desktop Chrome and is a plain size', () => {
    expect(devices['Desktop Chrome']?.viewport).toEqual({
      width: VIEWPORTS.laptop.width,
      height: VIEWPORTS.laptop.height,
    });
    expect('device' in VIEWPORTS.laptop).toBe(false);
  });

  it('breakpoint sizes equal the design-system breakpoints', () => {
    // @aazucena/config does not depend on design-system, so parse the token file.
    const src = readFileSync(
      new URL('../../../design-system/src/tokens/breakpoints.ts', import.meta.url),
      'utf8',
    );
    const bp = (name: string): number => {
      const m = new RegExp(`['"]?${name}['"]?:\\s*'(\\d+)px'`).exec(src);
      if (!m) throw new Error(`breakpoint ${name} not found`);
      return Number(m[1]);
    };
    expect(VIEWPORTS.small.width).toBe(bp('sm'));
    expect(VIEWPORTS.tablet.width).toBe(bp('md'));
    expect(VIEWPORTS['tablet-landscape'].width).toBe(bp('lg'));
    expect(VIEWPORTS.laptop.width).toBe(bp('xl'));
    expect(VIEWPORTS.desktop.width).toBe(bp('2xl'));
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
      styles: { width: '390px', height: '664px' },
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
