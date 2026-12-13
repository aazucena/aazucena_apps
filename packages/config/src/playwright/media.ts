import { devices, type Page } from '@playwright/test';
import { VIEWPORTS, type ViewportName } from '../viewports';

type Device = (typeof devices)[string];

/** Options for `test.use(...)`: a device descriptor without its browser type, or a plain viewport. */
export type ViewportOptions = Partial<Omit<Device, 'defaultBrowserType'>> & {
  viewport: { width: number; height: number };
};

/**
 * Context options for a named viewport. Sizes with a `device` emulate it
 * (touch, mobile flag, scale factor, user agent); the rest set only the size.
 * Chromium only, so the device's default browser type is dropped.
 * Use as `test.use(viewportOptions('phone'))`; it applies per context, not per page.
 */
export function viewportOptions(name: ViewportName): ViewportOptions {
  const entry: { width: number; height: number; device?: string } = VIEWPORTS[name];
  if (entry.device) {
    const descriptor = devices[entry.device];
    if (!descriptor) throw new Error(`unknown Playwright device: ${entry.device}`);
    const { defaultBrowserType: _browser, ...options } = descriptor;
    void _browser;
    return options;
  }
  return { viewport: { width: entry.width, height: entry.height } };
}

/** Resizes an existing page. A plain resize: no device emulation (use `viewportOptions`). */
export async function setViewport(page: Page, name: ViewportName): Promise<void> {
  const { width, height } = VIEWPORTS[name];
  await page.setViewportSize({ width, height });
}

export interface MediaOptions {
  colorScheme?: 'light' | 'dark';
  reducedMotion?: 'reduce' | 'no-preference';
}

/** Emulates the color scheme and motion preference. */
export async function useMedia(page: Page, options: MediaOptions): Promise<void> {
  await page.emulateMedia(options);
}
