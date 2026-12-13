import type { Page } from "@playwright/test";
import {
  allowConsole,
  expectFailures,
  useMedia,
  viewportOptions,
} from "@aazucena/config/playwright";
import { expect, seedVisitor, test } from "./support/test";

// Against the hermetic dev server the analytics URL and secret are empty, so
// PageViewTracker never configures telemetry and every page view logs this line.
// A deployed site has both set; it is dev-environment noise, not a site fault.
const TELEMETRY_UNSET =
  /^Telemetry config is not set\. Call setTelemetryConfig\(\) at app initialization\.$/;

test.use({ allowConsole: allowConsole(TELEMETRY_UNSET) });

const INNER_PAGES = [
  "/about",
  "/blog",
  "/projects",
  "/experiences",
  "/skills",
  "/journey",
  "/changelog",
  "/support",
];

/** True when the active element sits inside `selector`'s element. */
async function focusIsInside(page: Page, selector: string): Promise<boolean> {
  return page.evaluate(
    (sel) => !!document.querySelector(sel)?.contains(document.activeElement),
    selector,
  );
}

test.describe("returning visitor", () => {
  test.beforeEach(async ({ page }) => {
    await seedVisitor(page);
  });

  test("homepage loads", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.getByTestId("section-hero")).toBeVisible();
    await expect(page.locator("main#main-content")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Skip to main content" }),
    ).toBeAttached();
  });

  test("inner pages render", async ({ page }) => {
    for (const path of INNER_PAGES) {
      await test.step(path, async () => {
        const response = await page.goto(path);
        expect(response?.status(), `${path} status`).toBe(200);
        await expect(page.locator("h1"), `${path} h1`).toHaveCount(1);
        await expect(
          page.getByRole("navigation", { name: "Main" }),
          `${path} nav`,
        ).toBeVisible();
      });
    }
  });

  test("homepage section navigation", async ({ page }) => {
    await page.goto("/");
    // The dots stay out of the way on the hero; "See the work" leaves it.
    await expect(
      page.getByRole("button", { name: "Go to about section" }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "See the work" }).click();
    const about = page.getByRole("button", { name: "Go to about section" });
    const projects = page.getByRole("button", {
      name: "Go to projects section",
    });
    await expect(about).toHaveAttribute("aria-current", "step");

    await projects.click();
    await expect(projects).toHaveAttribute("aria-current", "step");
    await expect(about).not.toHaveAttribute("aria-current", "step");

    await about.click();
    await expect(about).toHaveAttribute("aria-current", "step");
    await expect(projects).not.toHaveAttribute("aria-current", "step");
  });

  test("dialogs open and close", async ({ page }) => {
    await page.goto("/");
    for (const [button, dialog] of [
      ["Settings", "Settings"],
      ["Information", "About this site"],
    ] as const) {
      await test.step(button, async () => {
        const trigger = page.getByRole("button", { name: button });
        await expect(async () => {
          await trigger.click();
          await expect(page.getByRole("dialog", { name: dialog })).toBeVisible({
            timeout: 1_000,
          });
        }).toPass();
        expect(
          await focusIsInside(page, `[role="dialog"][aria-label="${dialog}"]`),
          "focus is inside the dialog",
        ).toBe(true);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog", { name: dialog })).toBeHidden();
      });
    }
  });

  test("theme toggle on an inner page", async ({ page }) => {
    await page.goto("/about");
    const html = page.locator("html");
    const wasDark = await html.evaluate((el) => el.classList.contains("dark"));
    const toggle = page.getByRole("button", { name: "Toggle theme" });
    await expect(async () => {
      await toggle.click();
      await expect(html).toHaveClass(wasDark ? /^(?!.*\bdark\b)/ : /\bdark\b/, {
        timeout: 1_000,
      });
    }).toPass();
    const stored = await page.evaluate(() =>
      localStorage.getItem("aazucena-theme"),
    );
    expect(stored).toBe(wasDark ? "light" : "dark");

    await page.reload();
    await expect(html).toHaveClass(wasDark ? /^(?!.*\bdark\b)/ : /\bdark\b/);

    // With the site theme light, the homepage content still sits on the dark tokens.
    await page.evaluate(() => localStorage.setItem("aazucena-theme", "light"));
    await page.goto("/");
    await expect(page.getByTestId("section-hero")).toBeVisible();
    await expect(html).not.toHaveClass(/\bdark\b/);
    await expect(
      page.locator("div.dark:has([data-testid='section-hero'])").first(),
    ).toBeAttached();
  });

  test("homepage scene", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("canvas").first()).toBeAttached();
  });

  test("feeds respond", async ({ request }) => {
    const rss = await request.get("/rss.xml");
    expect(rss.status()).toBe(200);
    expect(await rss.text()).toContain("<rss");

    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain("<urlset");

    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    expect(await health.json()).toMatchObject({ status: "UP" });
  });
});

// An empty submit makes the contact action answer 400, which Chromium logs.
const BAD_REQUEST =
  /^Failed to load resource: the server responded with a status of 400 \(Bad Request\)$/;
// The 404 page is itself a 404 response, which Chromium logs.
const NOT_FOUND =
  /^Failed to load resource: the server responded with a status of 404 \(Not Found\)$/;

test.describe("contact", () => {
  test.use({
    allowConsole: allowConsole(TELEMETRY_UNSET, BAD_REQUEST),
    // The action's Zod input check (src/actions/contact.ts) rejects the empty submit.
    expectedFailures: expectFailures({
      url: /^http:\/\/localhost:4329\/_actions\/contact\/$/,
      status: 400,
    }),
  });
  test.beforeEach(async ({ page }) => {
    await seedVisitor(page);
  });

  test("contact form validation", async ({ page }) => {
    await page.goto("/contact");
    const form = page.locator("#contact-form");
    await expect(form).toBeVisible();
    // Skip the browser's own required-field check so the server action answers.
    await form.evaluate((el: HTMLFormElement) => {
      el.noValidate = true;
    });

    await expect(async () => {
      await page.getByRole("button", { name: "Send Message" }).click();
      for (const field of ["name", "email", "subject", "message"]) {
        await expect(page.locator(`#${field}-error`)).toContainText("▲", {
          timeout: 1_000,
        });
      }
    }).toPass();
    for (const field of ["name", "email", "subject", "message"]) {
      await expect(page.locator(`#${field}`)).toHaveAttribute(
        "aria-invalid",
        "true",
      );
    }

    // A valid form whose POST is blocked shows the error banner; nothing is sent.
    let posted = 0;
    await page.route(/\/_actions\/contact/, (route) => {
      posted += 1;
      return route.abort("blockedbyclient");
    });
    await page.locator("#name").fill("Jane Doe");
    await page.locator("#email").fill("jane@example.com");
    await page.locator("#subject").fill("Hello");
    await page.locator("#message").fill("This is a message of enough length.");
    await page.getByRole("button", { name: "Send Message" }).click();
    await expect(page.locator("#contact-error")).toBeVisible();
    await expect(page.locator("#contact-error")).toContainText(
      "Something went wrong",
    );
    await expect(
      page.getByRole("button", { name: "Send Message" }),
    ).toBeEnabled();
    expect(posted).toBe(1);
  });
});

test.describe("not found", () => {
  test.use({
    allowConsole: allowConsole(TELEMETRY_UNSET, NOT_FOUND),
    expectedFailures: expectFailures({
      url: /^http:\/\/localhost:4329\/does-not-exist$/,
      status: 404,
    }),
  });
  test.beforeEach(async ({ page }) => {
    await seedVisitor(page);
  });

  test("404 page", async ({ page }) => {
    const response = await page.goto("/does-not-exist");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("404");
    await expect(
      page.getByRole("link", { name: "Back to Safety" }),
    ).toHaveAttribute("href", "/");
  });
});

test.describe("reduced motion", () => {
  test("homepage scene", async ({ page }) => {
    await seedVisitor(page);
    await useMedia(page, { reducedMotion: "reduce" });
    await page.goto("/");
    await expect(page.getByTestId("section-hero")).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
    // The page still works: leaving the hero makes the section dots appear.
    await page.getByRole("button", { name: "See the work" }).click();
    await expect(
      page.getByRole("button", { name: "Go to about section" }),
    ).toHaveAttribute("aria-current", "step");
  });
});

test.describe("phone", () => {
  test.use(viewportOptions("phone"));

  test.beforeEach(async ({ page }) => {
    await seedVisitor(page);
  });

  test("homepage section navigation", async ({ page }) => {
    await page.goto("/");
    // Like the dots, the button stays away on the hero; "See the work" leaves it.
    const trigger = page.getByTestId("section-nav-fab-trigger");
    await expect(trigger).toHaveCount(0);
    await page.getByRole("button", { name: "See the work" }).click();
    await expect(trigger).toBeVisible();

    await trigger.click();
    await page.getByTestId("section-nav-item-2").click();
    await expect(page.getByTestId("section-nav-item-2")).toBeHidden();

    await trigger.click();
    await expect(page.getByTestId("section-nav-item-2")).toHaveAttribute(
      "aria-current",
      "step",
    );
    await page.getByTestId("section-nav-item-1").click();
    await trigger.click();
    await expect(page.getByTestId("section-nav-item-1")).toHaveAttribute(
      "aria-current",
      "step",
    );
  });

  test("dialogs open and close", async ({ page }) => {
    await page.goto("/about");
    const open = page.getByTestId("navbar-mobile-toggle");
    const menu = page.getByTestId("navbar-mobile-menu");
    await expect(async () => {
      await open.click();
      await expect(menu).toBeVisible({ timeout: 1_000 });
    }).toPass();
    await page.getByRole("button", { name: "Close menu" }).click();
    await expect(menu).toBeHidden();
  });

  test("phone layout", async ({ page }) => {
    await page.goto("/about");
    await expect(page.getByTestId("navbar-mobile-toggle")).toBeVisible();
    // The desktop link row is hidden at this width.
    await expect(
      page.getByTestId("navbar").locator('a[href="/about"]'),
    ).toBeHidden();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, "horizontal overflow in px").toBeLessThanOrEqual(0);
  });
});

test.describe("first visit", () => {
  test("first visit: overlays close", async ({ page }) => {
    await page.goto("/");
    // Rin's hello bubble opens a few seconds after load, behind the preloader.
    const bubble = page.getByText("Hi! I'm Rin.");
    await expect(bubble).toBeVisible({ timeout: 15_000 });
    // The preloader loads, then waits for the visitor to enter.
    const preloader = page.getByRole("status", { name: "Loading progress" });
    await page.getByRole("button", { name: "Enter Website" }).click();
    await expect(preloader).toBeHidden();
    await expect(page.locator("main#main-content")).toHaveCSS("opacity", "1");
    await expect(bubble).toBeHidden();
  });

  test("first visit: Rin's hello can be dismissed", async ({ page }) => {
    // Past the preloader (nothing sits over the bubble), but still a first visit to Rin.
    await page.addInitScript(() => {
      sessionStorage.setItem("portfolio-preloader-seen", "true");
    });
    await page.goto("/");
    await expect(page.getByText("Hi! I'm Rin.")).toBeVisible({
      timeout: 15_000,
    });
    await page.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.getByText("Hi! I'm Rin.")).toBeHidden();
  });
});
