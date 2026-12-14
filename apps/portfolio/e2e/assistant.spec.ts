import type { Page } from "@playwright/test";
import { allowConsole, expectFailures } from "@aazucena/config/playwright";
import { answer, mockReactions, mockRin } from "./support/rin-stream";
import { expect, seedVisitor, test } from "./support/test";

// See smoke.spec.ts: dev-environment noise, not a site fault.
const TELEMETRY_UNSET =
  /^Telemetry config is not set\. Call setTelemetryConfig\(\) at app initialization\.$/;

test.use({ allowConsole: allowConsole(TELEMETRY_UNSET) });

/** Opens the homepage-independent chat on /about and returns the composer. */
async function openChat(page: Page) {
  await page.goto("/about");
  const trigger = page.getByRole("button", { name: "Chat with Rin" });
  await expect(trigger).toBeVisible();
  const composer = page.getByRole("textbox", { name: "Message Rin" });
  const region = page.getByRole("region", { name: "Chat with Rin" });
  // A click before hydration does nothing; a second click after it would close the chat,
  // so click only while the region is absent and give it time to open.
  await expect(async () => {
    if (!(await region.isVisible())) await trigger.click();
    await expect(region).toBeVisible({ timeout: 4_000 });
  }).toPass();
  await expect(composer).toBeVisible();
  return composer;
}

/** The conversation; a hidden live region repeats each answer, so text is looked up here. */
const log = (page: Page) => page.getByRole("log", { name: "Conversation" });

async function ask(page: Page, text: string): Promise<void> {
  const composer = page.getByRole("textbox", { name: "Message Rin" });
  await composer.fill(text);
  await page.keyboard.press("Enter");
}

test.describe("Rin chat", () => {
  test.beforeEach(async ({ page }) => {
    await seedVisitor(page);
  });

  test("asks and shows the answer", async ({ page }) => {
    const rin = await mockRin(
      page,
      answer("I can tell you about the projects."),
    );
    await mockReactions(page);
    await openChat(page);
    await ask(page, "What has Aldrin built?");
    await expect(
      log(page).getByText("I can tell you about the projects."),
    ).toBeVisible();
    expect(rin.bodies).toHaveLength(1);
    const first = rin.bodies[0]!.messages.at(-1)!;
    expect(first.role).toBe("user");
    expect(first.parts.find((p) => p.type === "text")?.text).toBe(
      "What has Aldrin built?",
    );
  });

  test("fresh answer shows a live reaction bar", async ({ page }) => {
    await mockRin(
      page,
      answer("Here is my answer.", { trajectoryId: "traj_1" }),
    );
    const reactions = await mockReactions(page);
    await openChat(page);
    await ask(page, "Hello");
    await expect(log(page).getByText("Here is my answer.")).toBeVisible();

    const bar = page.getByRole("group", { name: "Reactions" });
    await expect(bar).toBeVisible();
    await expect(
      bar.getByRole("button", { name: "Add reaction" }),
    ).toBeEnabled();
    const thumb = bar.getByRole("button", { name: "👍 reaction" });
    await expect(thumb).toHaveAttribute("aria-pressed", "false");
    await thumb.click();
    await expect(thumb).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => reactions.calls.length).toBe(1);
    expect(reactions.calls[0]).toMatchObject({
      path: "reaction",
      body: {
        trajectoryId: "traj_1",
        reactionToken: "tok_e2e",
        emoji: "👍",
        action: "add",
      },
    });
  });

  test("reloaded answer is read-only", async ({ page }) => {
    await mockRin(
      page,
      answer("Here is my answer.", { trajectoryId: "traj_1" }),
    );
    await mockReactions(page);
    await openChat(page);
    await ask(page, "Hello");
    const thumb = page
      .getByRole("group", { name: "Reactions" })
      .getByRole("button", { name: "👍 reaction" });
    await thumb.click();
    await expect(thumb).toHaveAttribute("aria-pressed", "true");

    await page.reload();
    await openChat(page);
    await expect(log(page).getByText("Here is my answer.")).toBeVisible();
    const bar = page.getByRole("group", { name: "Reactions" });
    await expect(bar).toBeVisible();
    await expect(bar.getByRole("img", { name: "👍 reaction" })).toBeVisible();
    await expect(bar.getByRole("button")).toHaveCount(0);
  });

  test("the next message carries unread reactions", async ({ page }) => {
    const rin = await mockRin(page, (_body, i) =>
      answer(i === 0 ? "My first answer." : "My second answer.", {
        trajectoryId: `traj_${i + 1}`,
      }),
    );
    await mockReactions(page);
    await openChat(page);
    await ask(page, "First question");
    await expect(log(page).getByText("My first answer.")).toBeVisible();
    const think = page
      .getByRole("group", { name: "Reactions" })
      .getByRole("button", { name: "🤔 reaction" });
    await think.click();
    await expect(think).toHaveAttribute("aria-pressed", "true");

    await ask(page, "Second question");
    await expect(log(page).getByText("My second answer.")).toBeVisible();
    expect(rin.bodies).toHaveLength(2);
    expect(rin.bodies[0]!.reaction).toBeUndefined();
    expect(rin.bodies[1]!.reaction).toMatchObject({
      trajectoryId: "traj_1",
      reactionToken: "tok_e2e",
      emojis: ["🤔"],
      answerExcerpt: "My first answer.",
    });
  });

  test("reading choices answer the reading", async ({ page }) => {
    const rin = await mockRin(page, (_body, i) =>
      i === 0
        ? answer("My first answer.", { trajectoryId: "traj_1" })
        : answer(
            "Are you asking about the work or the person?\n\nHere is what I know.",
            {
              trajectoryId: "traj_2",
              before: [
                {
                  type: "data-reaction-reading",
                  id: "reading_1",
                  // the engine sends the id of the answer that was reacted to, not the new one
                  data: {
                    trajectoryId: "traj_1",
                    reactionToken: "tok_e2e",
                    mode: "reading",
                    reading: "Are you asking about the work or the person?",
                    meanings: [
                      { text: "I want to see the work", tone: "curious" },
                      { text: "I want to know the person", tone: "warm" },
                    ],
                  },
                },
              ],
            },
          ),
    );
    const reactions = await mockReactions(page);
    await openChat(page);
    await ask(page, "First question");
    await expect(log(page).getByText("My first answer.")).toBeVisible();
    const think = page
      .getByRole("group", { name: "Reactions" })
      .getByRole("button", { name: "🤔 reaction" });
    await think.click();
    await expect(think).toHaveAttribute("aria-pressed", "true");
    await ask(page, "Second question");

    const prompt = page.getByRole("group", {
      name: "Are you asking about the work or the person?",
    });
    await expect(prompt).toBeVisible();
    const choice = prompt.getByRole("button", {
      name: "I want to know the person",
    });
    await expect(choice).toBeEnabled();
    await choice.click();

    await expect.poll(() => rin.bodies.length).toBe(3);
    const confirm = reactions.calls.find((c) => c.path === "confirm");
    expect(confirm?.body).toMatchObject({
      trajectoryId: "traj_1",
      reactionToken: "tok_e2e",
      meaning: "I want to know the person",
      tone: "warm",
    });
    const sent = rin.bodies[2]!;
    expect(
      sent.messages.at(-1)!.parts.find((p) => p.type === "text")?.text,
    ).toBe("I want to know the person");
    expect(sent.readingSettled).toBe(true);
  });

  test("a single emoji message shows as a big emoji", async ({ page }) => {
    await mockRin(page, answer("I like that one too."));
    await mockReactions(page);
    await openChat(page);
    await ask(page, "😂");
    const sent = page.getByRole("img", { name: "Sent 😂" });
    await expect(sent).toBeVisible();
    await expect(log(page).getByText("I like that one too.")).toBeVisible();
    // the emoji bubble has no fill and no border
    const bubble = sent.locator("xpath=..");
    await expect(bubble).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    await expect(bubble).toHaveCSS("border-top-width", "0px");
  });

  test.describe("when the reply fails", () => {
    test.use({
      allowConsole: allowConsole(TELEMETRY_UNSET),
      expectedFailures: expectFailures({
        url: /\/api\/(brain|chat)$/,
        status: 500,
      }),
    });

    test("a failed reply offers retry", async ({ page }) => {
      const rin = await mockRin(page, (_body, i) =>
        i === 0 ? 500 : answer("Sorry for the wait. Here is my answer."),
      );
      await mockReactions(page);
      await openChat(page);
      await ask(page, "Hello");
      const alert = page.getByRole("alert");
      await expect(alert).toContainText("Rin couldn't reply. Try again.");
      await alert.getByRole("button", { name: "Retry" }).click();
      await expect(
        log(page).getByText("Sorry for the wait. Here is my answer."),
      ).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
      expect(rin.bodies).toHaveLength(2);
      const resent = rin.bodies[1]!.messages.at(-1)!;
      expect(resent.role).toBe("user");
      expect(resent.parts.find((p) => p.type === "text")?.text).toBe("Hello");
      await expect(log(page).getByText("Hello", { exact: true })).toHaveCount(
        1,
      );
    });
  });
});
