import { chromium, type FullConfig } from "@playwright/test";

/** Pages that between them pull in every lazily loaded dependency of the smoke suite. */
const WARM_PATHS = [
  "/",
  "/about",
  "/blog",
  "/projects",
  "/journey",
  "/support",
];
const MAX_PASSES = 4;

/**
 * Settles Vite's dependency cache before any test runs. On a cold cache `astro dev`
 * finds dependencies while pages load, re-optimizes, and answers requests for the
 * old chunks with 504 "Outdated Optimize Dep", which the console check would report
 * as a failure in whichever test happens to run first. This visits the pages until
 * a whole pass sees no 504; a warm cache needs one pass.
 */
export default async function globalSetup(config: FullConfig): Promise<void> {
  const baseURL = config.projects[0]?.use.baseURL;
  if (!baseURL) throw new Error("warm-up: no baseURL in the Playwright config");

  const browser = await chromium.launch();
  try {
    for (let pass = 1; pass <= MAX_PASSES; pass += 1) {
      const context = await browser.newContext({ serviceWorkers: "block" });
      let outdated = 0;
      context.on("response", (response) => {
        if (response.status() === 504) outdated += 1;
      });
      await context.route(
        (url) => url.origin !== new URL(baseURL).origin,
        (route) => route.abort(),
      );
      for (const path of WARM_PATHS) {
        const page = await context.newPage();
        await page.goto(new URL(path, baseURL).toString(), {
          waitUntil: "load",
        });
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await page.close();
      }
      await context.close();
      if (outdated === 0) return;
    }
    throw new Error(
      `warm-up: Vite was still re-optimizing dependencies after ${MAX_PASSES} passes`,
    );
  } finally {
    await browser.close();
  }
}
