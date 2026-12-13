export interface ViewportSize {
  width: number;
  height: number;
  label: string;
}

/** Eight viewports, sorted by width. */
export const VIEWPORTS = {
  'phone-small': { width: 320, height: 568, label: 'Phone small' },
  phone: { width: 390, height: 844, label: 'Phone' },
  'phone-large': { width: 430, height: 932, label: 'Phone large' },
  tablet: { width: 768, height: 1024, label: 'Tablet' },
  'tablet-landscape': { width: 1024, height: 768, label: 'Tablet landscape' },
  laptop: { width: 1280, height: 800, label: 'Laptop' },
  desktop: { width: 1440, height: 900, label: 'Desktop' },
  'desktop-wide': { width: 1920, height: 1080, label: 'Desktop wide' },
} as const satisfies Record<string, ViewportSize>;

export type ViewportName = keyof typeof VIEWPORTS;

/** The viewports CI runs. */
export const CI_VIEWPORTS: readonly ViewportName[] = ['phone', 'tablet', 'laptop'];

/** Shape of Storybook's `parameters.viewport.options`. */
export function toStorybookViewports(): Record<
  string,
  { name: string; styles: { width: string; height: string } }
> {
  return Object.fromEntries(
    Object.entries(VIEWPORTS).map(([key, v]) => [
      key,
      { name: v.label, styles: { width: `${v.width}px`, height: `${v.height}px` } },
    ]),
  );
}
