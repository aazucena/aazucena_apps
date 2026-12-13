import type { Page } from "@playwright/test";
import { allowConsole, expectFailures } from "@aazucena/config/playwright";
import { expect, seedVisitor, test } from "./support/test";

const MODES = ["light", "dark"] as const;
type Mode = (typeof MODES)[number];

// Against the hermetic dev server the analytics URL and secret are empty, so
// PageViewTracker never configures telemetry and every page view logs this line.
const TELEMETRY_UNSET =
  /^Telemetry config is not set\. Call setTelemetryConfig\(\) at app initialization\.$/;
// The 404 page is itself a 404 response, which Chromium logs.
const NOT_FOUND =
  /^Failed to load resource: the server responded with a status of 404 \(Not Found\)$/;

const PAGES = [
  "/",
  "/about",
  "/blog",
  "/blog/e2e-post",
  "/projects",
  "/projects/e2e-project",
  "/experiences",
  "/skills",
  "/journey",
  "/contact",
  "/support",
  "/changelog",
];

test.use({ allowConsole: allowConsole(TELEMETRY_UNSET, NOT_FOUND) });

/** Stores the theme the site reads and matches the media query. */
async function prepare(page: Page, mode: Mode): Promise<void> {
  await seedVisitor(page);
  await page.addInitScript(
    (m) => localStorage.setItem("aazucena-theme", m),
    mode,
  );
  // Same as the shared `useMedia`, called directly: the react-hooks lint rule reads that name as a hook.
  await page.emulateMedia({ colorScheme: mode });
}

/** Fails the test when <html> is not in the mode under test, so it can't pass in the wrong one. */
async function expectMode(page: Page, mode: Mode): Promise<void> {
  const html = page.locator("html");
  if (mode === "dark") await expect(html).toHaveClass(/\bdark\b/);
  else await expect(html).not.toHaveClass(/\bdark\b/);
}

for (const mode of MODES) {
  test.describe(`${mode} mode`, () => {
    for (const path of PAGES) {
      test(`${path} has no serious violations (${mode})`, async ({
        page,
        axe,
      }) => {
        await prepare(page, mode);
        const response = await page.goto(path);
        expect(response?.status(), `${path} status`).toBe(200);
        await expect(page.locator("main#main-content")).toBeVisible();
        if (path === "/") {
          await expect(page.getByTestId("section-hero")).toBeVisible();
          // The hero text fades in; axe would read its colour mid-fade as low contrast.
          await expect
            .poll(() =>
              page.evaluate(() => {
                const hero = document.querySelector(
                  '[data-testid="section-hero"]',
                );
                if (!hero) return -1;
                const texts = [hero, ...hero.querySelectorAll("*")].filter(
                  (el) =>
                    Array.from(el.childNodes).some(
                      (n) =>
                        n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
                    ),
                );
                return texts.filter((el) => {
                  for (let e: Element | null = el; e; e = e.parentElement) {
                    if (Number(getComputedStyle(e).opacity) < 1) return true;
                  }
                  return false;
                }).length;
              }),
            )
            .toBe(0);
        }
        await expectMode(page, mode);
        await axe.check();
      });
    }

    test.describe("404", () => {
      test.use({
        allowConsole: allowConsole(TELEMETRY_UNSET, NOT_FOUND),
        expectedFailures: expectFailures({
          url: /^http:\/\/localhost:4329\/404$/,
          status: 404,
        }),
      });

      test(`/404 has no serious violations (${mode})`, async ({
        page,
        axe,
      }) => {
        await prepare(page, mode);
        await page.goto("/404");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText("404");
        await expectMode(page, mode);
        await axe.check();
      });
    });
  });
}
