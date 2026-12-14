import { chromium, type FullConfig } from "@playwright/test";
import { E2E_NOT_FOUND_PAGE, E2E_PAGES } from "./pages";

/** Every page the specs visit, so each lazily loaded dependency is compiled before the first test. */
const WARM_PATHS = [...E2E_PAGES, E2E_NOT_FOUND_PAGE];
const MAX_PASSES = 4;
/**
 * Whole warm-up budget. A cold compile of every page takes about a minute on the dev
 * machine; CI starts with no Vite cache on a shared executor, so it gets three times that.
 */
const DEADLINE_MS = process.env.CI ? 360_000 : 120_000;
/** One page load or network-idle wait; a healthy page needs a few seconds. */
const STEP_TIMEOUT_MS = 20_000;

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

  const startedAt = Date.now();
  const browser = await chromium.launch();
  try {
    for (let pass = 1; pass <= MAX_PASSES; pass += 1) {
      const passStartedAt = Date.now();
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
        if (Date.now() - startedAt > DEADLINE_MS) {
          throw new Error(
            `warm-up: gave up after ${DEADLINE_MS / 1000} s (pass ${pass}, before ${path}); is the dev server healthy?`,
          );
        }
        const page = await context.newPage();
        await page
          .goto(new URL(path, baseURL).toString(), {
            waitUntil: "load",
            timeout: STEP_TIMEOUT_MS,
          })
          .catch((error: unknown) => {
            throw new Error(
              `warm-up: ${path} did not load within ${STEP_TIMEOUT_MS / 1000} s: ${String(error)}`,
            );
          });
        await page
          .waitForLoadState("networkidle", { timeout: STEP_TIMEOUT_MS })
          .catch(() => undefined);
        await page.close();
      }
      await context.close();
      console.log(
        `warm-up: pass ${pass} took ${((Date.now() - passStartedAt) / 1000).toFixed(1)} s, ${outdated} outdated-dependency 504s`,
      );
      if (outdated === 0) return;
    }
    throw new Error(
      `warm-up: Vite was still re-optimizing dependencies after ${MAX_PASSES} passes`,
    );
  } finally {
    await browser.close();
  }
}
