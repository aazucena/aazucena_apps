import { describe, expect, it } from "vitest";
import {
  PINNED,
  STARTER_QUICK,
  cleanContext,
  cleanReactionContext,
  cleanReadingSettled,
  quickRow,
  toReactionPart,
  trajectoryPart,
  isReactionEmoji,
} from "../reaction-parts";

const ctx = {
  trajectoryId: "traj_1",
  reactionToken: "123.abc",
  emojis: ["🤔"],
  answerExcerpt: "  an answer  ",
};

describe("quickRow", () => {
  it("is the pinned thumbs plus the starter set with no ranking", () => {
    expect(quickRow([])).toEqual([...PINNED, ...STARTER_QUICK]);
  });
  it("does not duplicate thumbs that lead the ranking", () => {
    const row = quickRow([{ emoji: "👍" }, { emoji: "🔥" }, { emoji: "👎" }]);
    expect(row.filter((e) => e === "👍")).toHaveLength(1);
    expect(row.slice(0, 3)).toEqual(["👍", "👎", "🔥"]);
  });
  it("always has six distinct entries", () => {
    for (const top of [
      [],
      [{ emoji: "🤔" }],
      ["a", "b", "c", "d", "e", "f"].map((emoji) => ({ emoji })),
    ]) {
      const row = quickRow(top);
      expect(row).toHaveLength(6);
      expect(new Set(row).size).toBe(6);
    }
  });
});

describe("cleanReactionContext", () => {
  it("trims the excerpt and keeps a clean context", () => {
    expect(cleanReactionContext(ctx)).toEqual({
      ...ctx,
      answerExcerpt: "an answer",
    });
  });
  it("keeps newlines and tabs in the excerpt", () => {
    expect(
      cleanReactionContext({ ...ctx, answerExcerpt: "a\n\tb" })?.answerExcerpt,
    ).toBe("a\n\tb");
  });
  it("drops extra keys", () => {
    expect(cleanReactionContext({ ...ctx, extra: 1 })).not.toHaveProperty(
      "extra",
    );
  });
  it.each([
    ["not an object", "x"],
    ["array", []],
    ["oversized excerpt", { ...ctx, answerExcerpt: "a".repeat(501) }],
    ["empty excerpt", { ...ctx, answerExcerpt: "  " }],
    ["no emojis", { ...ctx, emojis: [] }],
    ["six emojis", { ...ctx, emojis: ["a", "b", "c", "d", "e", "f"] }],
    ["multi-line emoji", { ...ctx, emojis: ["a\nb"] }],
    ["wrong-type emoji", { ...ctx, emojis: [1] }],
    ["multi-line token", { ...ctx, reactionToken: "a\nb" }],
    ["oversized token", { ...ctx, reactionToken: "a".repeat(129) }],
    ["bad trajectory id", { ...ctx, trajectoryId: "a b" }],
    ["NUL in excerpt", { ...ctx, answerExcerpt: "a\u0000b" }],
    ["DEL in excerpt", { ...ctx, answerExcerpt: "a\u007fb" }],
    ["bidi override in excerpt", { ...ctx, answerExcerpt: "a\u202eb" }],
    ["bidi isolate in excerpt", { ...ctx, answerExcerpt: "a\u2067b" }],
    ["zero-width in excerpt", { ...ctx, answerExcerpt: "a\u200bb" }],
    ["BOM in excerpt", { ...ctx, answerExcerpt: "a\ufeffb" }],
    ["wrong-type id", { ...ctx, trajectoryId: 5 }],
  ])("rejects %s", (_n, v) => {
    expect(cleanReactionContext(v)).toBeUndefined();
  });
});

describe("compound emojis joined by ZWJ", () => {
  const ok = ["👨‍👩‍👧", "🏳️‍🌈", "👩‍💻", "🇨🇦"];
  const bad = ["a\u200db", "\u200d", "\u200b👍", "👍🏽\u200d"];
  it.each(ok)("accepts %s as a reaction emoji", (e) => {
    expect(cleanReactionContext({ ...ctx, emojis: [e] })?.emojis).toEqual([e]);
  });
  it.each(ok)("accepts %s as Rin's reaction emoji", (e) => {
    expect(
      toReactionPart("rin_reaction", JSON.stringify({ emoji: e })),
    ).toEqual({
      type: "data-rin-reaction",
      data: { emoji: e },
    });
  });
  it.each(bad)("rejects %j as a reaction emoji", (e) => {
    expect(cleanReactionContext({ ...ctx, emojis: [e] })).toBeUndefined();
    expect(
      toReactionPart("rin_reaction", JSON.stringify({ emoji: e })),
    ).toBeNull();
  });
  it("keeps a ZWJ emoji in the excerpt and rejects a stray joiner", () => {
    expect(
      cleanReactionContext({ ...ctx, answerExcerpt: "Built by 👨‍👩‍👧 folks" }),
    ).toBeDefined();
    expect(
      cleanReactionContext({ ...ctx, answerExcerpt: "pa\u200dypal" }),
    ).toBeUndefined();
  });
});

describe("isReactionEmoji matches the engine's rule", () => {
  const KISS = "👩🏻\u200d❤️\u200d💋\u200d👨🏼";
  it.each([
    "👍",
    "👍🏽",
    "🤔",
    "👨\u200d👩\u200d👧",
    "🏳️\u200d🌈",
    "👨🏽\u200d💻",
    "❤️\u200d🔥",
    "🇨🇦",
    "🏴\u{E0067}\u{E0062}\u{E0073}\u{E0063}\u{E0074}\u{E007F}",
  ])("accepts %s", (e) => {
    expect(isReactionEmoji(e)).toBe(true);
  });
  it.each([
    ["a 35-byte skin-tone kiss", KISS],
    ["two graphemes", "👍👍"],
    ["an emoji and a letter", "🤔a"],
    ["a trailing joiner", "👍\u200d"],
    ["a leading joiner", "\u200d👍"],
    ["a joiner before FE0F", "👍\u200d\ufe0f"],
    ["a joiner after FE0F", "👍\ufe0f\u200d"],
    ["a joiner after a skin tone", "👍🏽\u200d"],
    ["a ZWNJ", "👍\u200c"],
    ["a combining mark", "👍\u0301"],
    ["tags on a thumb", "👍\u{E0041}\u{E007F}"],
    ["a keycap", "1️⃣"],
    ["a letter", "a"],
    ["empty", ""],
    ["not a string", 1],
  ])("refuses %s", (_n, e) => {
    expect(isReactionEmoji(e)).toBe(false);
  });
  it("is longer than 32 UTF-16 units only in bytes: the kiss is 15 units", () => {
    expect(KISS.length).toBeLessThanOrEqual(32);
    expect(new TextEncoder().encode(KISS).length).toBe(35);
  });
  it("cleanReactionContext keeps the accepted emojis and drops the rest", () => {
    expect(
      cleanReactionContext({ ...ctx, emojis: ["🤔", KISS, "👍\u200d", "💡"] })
        ?.emojis,
    ).toEqual(["🤔", "💡"]);
    expect(cleanReactionContext({ ...ctx, emojis: [KISS] })).toBeUndefined();
  });
});

describe("cleanContext and cleanReadingSettled", () => {
  it("defaults to worded", () => {
    expect(cleanContext("emoji_only")).toBe("emoji_only");
    for (const v of ["other", 1, null, undefined, "emoji_only\n"])
      expect(cleanContext(v)).toBe("worded");
  });
  it("is true only for boolean true", () => {
    expect(cleanReadingSettled(true)).toBe(true);
    for (const v of ["true", 1, null, undefined])
      expect(cleanReadingSettled(v)).toBe(false);
  });
});

describe("toReactionPart", () => {
  it("maps a reading, including null id and token", () => {
    const data = {
      trajectory_id: null,
      reaction_token: null,
      mode: "reading",
      reading: "thinking",
      meanings: [{ text: "hm", tone: "neutral" }],
    };
    expect(toReactionPart("reaction_reading", JSON.stringify(data))).toEqual({
      type: "data-reaction-reading",
      data: {
        trajectoryId: null,
        reactionToken: null,
        mode: "reading",
        reading: "thinking",
        meanings: [{ text: "hm", tone: "neutral" }],
      },
    });
  });
  it("maps rin_reaction and emotion", () => {
    expect(toReactionPart("rin_reaction", '{"emoji":"💡"}')).toEqual({
      type: "data-rin-reaction",
      data: { emoji: "💡" },
    });
    expect(toReactionPart("emotion", '{"emotion":"happy"}')).toEqual({
      type: "data-emotion",
      data: { emotion: "happy" },
    });
  });
  it("rejects a bad emotion, bad mode, bad JSON and other events", () => {
    expect(toReactionPart("emotion", '{"emotion":"furious"}')).toBeNull();
    expect(
      toReactionPart("reaction_reading", '{"mode":"x","meanings":[]}'),
    ).toBeNull();
    expect(toReactionPart("emotion", "nope")).toBeNull();
    expect(toReactionPart("flag", '{"quote":"x"}')).toBeNull();
  });
});

describe("trajectoryPart", () => {
  it("maps id and token", () => {
    expect(
      trajectoryPart({ trajectory_id: "t1", reaction_token: "tok" }),
    ).toEqual({
      type: "data-trajectory",
      data: { trajectoryId: "t1", reactionToken: "tok" },
    });
  });
  it("is null without a token", () => {
    expect(
      trajectoryPart({ trajectory_id: "t1", reaction_token: null }),
    ).toBeNull();
    expect(trajectoryPart({ trajectory_id: "t1" })).toBeNull();
  });
});
