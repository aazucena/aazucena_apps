import type { Page } from "@playwright/test";
import { test as base, expect } from "@aazucena/config/playwright";

/**
 * Marks the visitor as returning, so the preloader, the Rin popover and the
 * Rin transparency notice stay out of the way. Keys and values are the ones the
 * app checks (`useShowOnce`, `BaseLayout.astro`, `assistant/constants.ts`).
 */
export async function seedVisitor(page: Page): Promise<void> {
  await page.addInitScript(() => {
    sessionStorage.setItem("portfolio-preloader-seen", "true");
    localStorage.setItem("rin_popover_shown", "true");
    localStorage.setItem("rin_transparency_v1", "true");
  });
}

export const test = base;
export { expect };
