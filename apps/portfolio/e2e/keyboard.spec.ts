import type { Page } from "@playwright/test";
import { allowConsole, viewportOptions } from "@aazucena/config/playwright";
import { expect, seedVisitor, test } from "./support/test";

// See smoke.spec.ts: dev-environment noise, not a site fault.
const TELEMETRY_UNSET =
  /^Telemetry config is not set\. Call setTelemetryConfig\(\) at app initialization\.$/;

test.use({ allowConsole: allowConsole(TELEMETRY_UNSET) });

/** Presses Tab until the focused element's aria-label is `label`; fails after `max` presses. */
async function tabTo(page: Page, label: string, max = 80): Promise<void> {
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press("Tab");
    const hit = await page.evaluate(
      (l) => document.activeElement?.getAttribute("aria-label") === l,
      label,
    );
    if (hit) return;
  }
  throw new Error(`Tab never reached "${label}" in ${max} presses`);
}

/** True when the active element sits inside `selector`'s element. */
async function focusIsInside(page: Page, selector: string): Promise<boolean> {
  return page.evaluate(
    (sel) => !!document.querySelector(sel)?.contains(document.activeElement),
    selector,
  );
}

test.describe("Rin", () => {
  test.beforeEach(async ({ page }) => {
    // Seed the preloader and popover only: the transparency notice must appear.
    await page.addInitScript(() => {
      sessionStorage.setItem("portfolio-preloader-seen", "true");
      localStorage.setItem("rin_popover_shown", "true");
    });
  });

  test("Rin's panel traps focus and returns it", async ({ page }) => {
    await page.goto("/about");
    await expect(page.locator("main#main-content")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Chat with Rin" }),
    ).toBeVisible();
    await tabTo(page, "Chat with Rin", 150);
    const trigger = page.getByRole("button", { name: "Chat with Rin" });
    await expect(trigger).toBeFocused();

    await page.keyboard.press("Enter");
    const region = page.getByRole("region", { name: "Chat with Rin" });
    await expect(region).toBeVisible();
    // The transparency notice covers the chat on a first visit.
    const notice = page.locator(
      '[role="region"][aria-label="Chat with Rin"] [role="dialog"]',
    );
    await expect(notice).toBeVisible();
    expect(
      await focusIsInside(page, '[role="region"][aria-label="Chat with Rin"]'),
      "focus moved into the chat",
    ).toBe(true);

    // Tab around well past the number of controls: focus stays inside the open overlay.
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press("Tab");
      expect(
        await focusIsInside(
          page,
          '[role="region"][aria-label="Chat with Rin"] [role="dialog"]',
        ),
        `Tab ${i + 1} stays in the notice`,
      ).toBe(true);
    }

    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press("Shift+Tab");
      expect(
        await focusIsInside(
          page,
          '[role="region"][aria-label="Chat with Rin"] [role="dialog"]',
        ),
        `Shift+Tab ${i + 1} stays in the notice`,
      ).toBe(true);
    }

    // Escape closes the notice first, the chat stays open.
    await page.keyboard.press("Escape");
    await expect(notice).toBeHidden();
    await expect(region).toBeVisible();
    await expect(page.getByTestId("assistant-input")).toBeFocused();

    // The chat is not modal (its last control hands focus on to the trigger), so only
    // check that Shift+Tab walks back through the chat's own controls.
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press("Shift+Tab");
      expect(
        await focusIsInside(
          page,
          '[role="region"][aria-label="Chat with Rin"]',
        ),
        `Shift+Tab ${i + 1} stays in the chat`,
      ).toBe(true);
    }

    // The second Escape closes the chat and returns focus to the trigger.
    await page.keyboard.press("Escape");
    await expect(region).toBeHidden();
    await expect(
      page.getByRole("button", { name: "Chat with Rin" }),
    ).toBeFocused();
  });
});

test.describe("returning visitor", () => {
  test.beforeEach(async ({ page }) => {
    await seedVisitor(page);
  });

  test("toolbar Settings popover closes with Escape", async ({ page }) => {
    await page.goto("/");
    const trigger = page.getByRole("button", { name: "Settings" });
    await expect(async () => {
      await trigger.focus();
      await page.keyboard.press("Enter");
      await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible({
        timeout: 1_000,
      });
    }).toPass();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeHidden();
    await expect(trigger).toBeFocused();
  });

  test("skip link moves focus to main", async ({ page }) => {
    await page.goto("/about");
    await expect(page.locator("main#main-content")).toBeVisible();
    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: "Skip to main content" });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main-content$/);
    // Focus is on main or inside it, not left on the link.
    await expect(skip).not.toBeFocused();
    expect(await focusIsInside(page, "main#main-content")).toBe(true);
  });
});

test.describe("phone", () => {
  test.use(viewportOptions("phone"));

  test.beforeEach(async ({ page }) => {
    await seedVisitor(page);
  });

  test("mobile menu traps focus and returns it", async ({ page }) => {
    await page.goto("/about");
    const toggle = page.getByTestId("navbar-mobile-toggle");
    const menu = page.getByTestId("navbar-mobile-menu");
    await expect(async () => {
      await toggle.focus();
      await page.keyboard.press("Enter");
      await expect(menu).toBeVisible({ timeout: 1_000 });
    }).toPass();
    expect(
      await focusIsInside(page, '[data-testid="navbar-mobile-menu"]'),
      "focus moved into the menu",
    ).toBe(true);
    for (let i = 0; i < 14; i += 1) {
      await page.keyboard.press("Tab");
      expect(
        await focusIsInside(page, '[data-testid="navbar-mobile-menu"]'),
        `Tab ${i + 1}`,
      ).toBe(true);
    }
    for (let i = 0; i < 14; i += 1) {
      await page.keyboard.press("Shift+Tab");
      expect(
        await focusIsInside(page, '[data-testid="navbar-mobile-menu"]'),
        `Shift+Tab ${i + 1}`,
      ).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(toggle).toBeFocused();
  });
});
