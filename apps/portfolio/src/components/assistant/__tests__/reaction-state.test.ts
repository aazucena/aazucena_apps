import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  applyLocal,
  bigEmoji,
  emojiOnly,
  emojiStreak,
  excerpt,
  isThumb,
} from "../reaction-state";
import { cleanReactionContext } from "~/lib/utils/chat/reaction-parts";

const FAMILY = "👨‍👩‍👧";
const PRIDE = "🏳️‍🌈";

describe("emojiOnly", () => {
  it("returns the emojis", () => {
    expect(emojiOnly("😂")).toEqual(["😂"]);
    expect(emojiOnly("👍🏽 🎉")).toEqual(["👍🏽", "🎉"]);
    expect(emojiOnly(FAMILY)).toEqual([FAMILY]);
    expect(emojiOnly(PRIDE)).toEqual([PRIDE]);
    expect(emojiOnly("🇨🇦")).toEqual(["🇨🇦"]);
  });
  it("returns null otherwise", () => {
    expect(emojiOnly("😂 lol")).toBeNull();
    expect(emojiOnly("😂😂😂😂")).toBeNull();
    expect(emojiOnly("")).toBeNull();
    expect(emojiOnly("  ")).toBeNull();
  });
});

describe("bigEmoji", () => {
  it("is set for exactly one emoji", () => {
    expect(bigEmoji("😂")).toBe("😂");
    expect(bigEmoji("👍🏽")).toBe("👍🏽");
    expect(bigEmoji(FAMILY)).toBe(FAMILY);
    expect(bigEmoji(PRIDE)).toBe(PRIDE);
    expect(bigEmoji("🇨🇦")).toBe("🇨🇦");
    expect(bigEmoji(" 😂 ")).toBe("😂");
  });
  it("is null for several or worded", () => {
    expect(bigEmoji("😂😂")).toBeNull();
    expect(bigEmoji("🤔 😂")).toBeNull();
    expect(bigEmoji("😂 lol")).toBeNull();
  });
});

describe("emojiStreak", () => {
  it("counts emoji-only runs", () => {
    expect(emojiStreak(["😂"])).toBe(true);
    expect(emojiStreak(["hello", "😂"])).toBe(false);
    expect(emojiStreak(["😂", "🎉"])).toBe(true);
    expect(emojiStreak(["😂", "so"])).toBe(false);
    expect(emojiStreak([])).toBe(false);
  });
});

describe("applyLocal", () => {
  const cases = JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL(
          "../../../../../../services/intel-engine/tests/fixtures/reaction_cases.json",
          import.meta.url,
        ),
      ),
      "utf8",
    ),
  ) as Array<{
    current: string[];
    emoji: string;
    action: "add" | "remove";
    expect: string[] | "cap";
  }>;
  it("reads a non-empty shared table", () => {
    expect(cases.length).toBeGreaterThan(10);
  });
  it.each(cases.map((c, i) => [i, c] as const))("shared case %i", (_i, c) => {
    expect(applyLocal(c.current, c.emoji, c.action)).toEqual(c.expect);
  });
});

describe("isThumb", () => {
  it("strips skin tones, FE0F and joiners, as the engine's _thumb_base does", () => {
    expect(isThumb("👍🏽")).toBe(true);
    expect(isThumb("👎\ufe0f")).toBe(true);
    expect(isThumb("👍\u200d")).toBe(true);
    expect(isThumb("🤔")).toBe(false);
    expect(applyLocal(["👎", "🤔"], "👍🏽", "add")).toEqual(["🤔", "👍🏽"]);
  });
});

describe("excerpt", () => {
  it("keeps short text", () => {
    expect(excerpt("hi")).toBe("hi");
  });
  it("never splits a compound emoji", () => {
    const out = excerpt("a".repeat(499) + FAMILY);
    expect(out).toBe("a".repeat(499));
    expect(
      cleanReactionContext({
        trajectoryId: "t1",
        reactionToken: "tok",
        emojis: ["👍"],
        answerExcerpt: out,
      }),
    ).toBeDefined();
  });
  it("cuts long text at 500", () => {
    expect(excerpt("a".repeat(900))).toHaveLength(500);
  });
});
