export interface ViewportSize {
  width: number;
  height: number;
  label: string;
  /** Playwright device name; its viewport equals this size (checked by a test). */
  device?: string;
}

/**
 * Eight viewports, sorted by width. Each size comes from a Playwright device
 * or a design-system breakpoint (`packages/design-system/src/tokens/breakpoints.ts`).
 */
export const VIEWPORTS = {
  'phone-small': { width: 320, height: 568, label: 'Phone small', device: 'iPhone SE' },
  phone: { width: 390, height: 664, label: 'Phone', device: 'iPhone 13' },
  small: { width: 640, height: 800, label: 'Small' },
  tablet: { width: 768, height: 1024, label: 'Tablet', device: 'iPad Mini' },
  'tablet-landscape': {
    width: 1024,
    height: 768,
    label: 'Tablet landscape',
    device: 'iPad Mini landscape',
  },
  laptop: { width: 1280, height: 720, label: 'Laptop' },
  desktop: { width: 1536, height: 864, label: 'Desktop' },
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
