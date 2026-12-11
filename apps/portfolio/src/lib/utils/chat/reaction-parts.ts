import { RIN_EMOTIONS, type RinEmotion } from "@aazucena/constants";

/** Offered when the analytics ranking has too few emojis (or is unreachable). */
export const STARTER_QUICK = ["🤔", "💡", "😂", "❤️"];
/** Always first in the quick row. */
export const PINNED = ["👍", "👎"];

const QUICK_SLOTS = 4;
const MAX_EMOJIS = 5;
const MAX_EMOJI_CHARS = 32;
const MAX_EXCERPT_CHARS = 500;
const MAX_TOKEN_CHARS = 128;
const MAX_ID_CHARS = 64;
/** Same shape the engine accepts for a trajectory id. */
const ID_PATTERN = /^[A-Za-z0-9_]+$/;
const CONTROL = new RegExp(
  // eslint-disable-next-line no-control-regex
  "[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069\\ufeff]",
);

/** A joiner that sits between two pictographic characters, so compound emojis (family, flag, profession) survive. */
const EMOJI_JOIN =
  /(\p{Extended_Pictographic}(?:\uFE0F|[\u{1F3FB}-\u{1F3FF}])?)\u200D(?=\p{Extended_Pictographic})/gu;
const withoutEmojiJoins = (v: string): string => v.replace(EMOJI_JOIN, "$1");

/** C0 controls except tab and newline, DEL, bidi overrides and isolates, zero-width characters. */
const EXCERPT_FORBIDDEN = new RegExp(
  // eslint-disable-next-line no-control-regex
  "[\\u0000-\\u0008\\u000b-\\u001f\\u007f\\u202a-\\u202e\\u2066-\\u2069\\u200b-\\u200d\\ufeff]",
);

/** One short reaction emoji: a plain line, where U+200D is allowed only between pictographic characters. */
const isEmoji = (v: unknown, max: number): v is string =>
  typeof v === "string" &&
  v.length > 0 &&
  v.length <= max &&
  !CONTROL.test(withoutEmojiJoins(v));

export type ReactionContext = {
  trajectoryId: string;
  reactionToken: string;
  emojis: string[];
  answerExcerpt: string;
};

export type ReactionMeaning = { text: string; tone: string };

export type ReactionDataParts = {
  "reaction-reading": {
    trajectoryId: string | null;
    reactionToken: string | null;
    mode: "reading" | "no_reading";
    reading: string | null;
    meanings: ReactionMeaning[];
  };
  "rin-reaction": { emoji: string };
  emotion: { emotion: RinEmotion };
  trajectory: { trajectoryId: string; reactionToken: string };
};

export type ReactionPart =
  | {
      type: "data-reaction-reading";
      data: ReactionDataParts["reaction-reading"];
    }
  | { type: "data-rin-reaction"; data: ReactionDataParts["rin-reaction"] }
  | { type: "data-emotion"; data: ReactionDataParts["emotion"] };

export type TrajectoryPart = {
  type: "data-trajectory";
  data: ReactionDataParts["trajectory"];
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** One short line with no control or invisible characters. */
const isPlainLine = (v: unknown, max: number): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= max && !CONTROL.test(v);

/** The quick-reaction row: the two pinned thumbs, then four popular emojis, padded from the starter set (always 6). */
export function quickRow(top: Array<{ emoji: string }>): string[] {
  const row = [...PINNED];
  for (const source of [top, STARTER_QUICK.map((emoji) => ({ emoji }))]) {
    for (const { emoji } of source) {
      if (row.length >= PINNED.length + QUICK_SLOTS) break;
      if (typeof emoji === "string" && emoji && !row.includes(emoji))
        row.push(emoji);
    }
  }
  return row;
}

/** The reaction a visitor's message carries back to the engine, or undefined when any field is off. */
export function cleanReactionContext(
  value: unknown,
): ReactionContext | undefined {
  if (!isObject(value)) return undefined;
  const { trajectoryId, reactionToken, emojis, answerExcerpt } = value;
  if (
    !isPlainLine(trajectoryId, MAX_ID_CHARS) ||
    !ID_PATTERN.test(trajectoryId)
  )
    return undefined;
  if (!isPlainLine(reactionToken, MAX_TOKEN_CHARS)) return undefined;
  if (
    !Array.isArray(emojis) ||
    emojis.length < 1 ||
    emojis.length > MAX_EMOJIS ||
    !emojis.every((e) => isEmoji(e, MAX_EMOJI_CHARS))
  )
    return undefined;
  if (typeof answerExcerpt !== "string") return undefined;
  const excerpt = answerExcerpt.trim();
  if (!excerpt || excerpt.length > MAX_EXCERPT_CHARS) return undefined;
  if (EXCERPT_FORBIDDEN.test(withoutEmojiJoins(excerpt))) return undefined;
  return {
    trajectoryId,
    reactionToken,
    emojis: emojis as string[],
    answerExcerpt: excerpt,
  };
}

/** How the message was written; anything but "emoji_only" counts as worded. */
export function cleanContext(value: unknown): "worded" | "emoji_only" {
  return value === "emoji_only" ? "emoji_only" : "worded";
}

/** True only for a real boolean true. */
export function cleanReadingSettled(value: unknown): boolean {
  return value === true;
}

const nullableId = (v: unknown, max: number): string | null | undefined => {
  if (v === null || v === undefined) return null;
  return isPlainLine(v, max) ? v : undefined;
};

/** Maps an engine event to a reaction data part; null for any other event or malformed data. */
export function toReactionPart(
  event: string,
  data: string,
): ReactionPart | null {
  if (
    event !== "reaction_reading" &&
    event !== "rin_reaction" &&
    event !== "emotion"
  )
    return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  if (!isObject(parsed)) return null;

  if (event === "emotion") {
    const { emotion } = parsed;
    if (!(RIN_EMOTIONS as readonly unknown[]).includes(emotion)) return null;
    return { type: "data-emotion", data: { emotion: emotion as RinEmotion } };
  }
  if (event === "rin_reaction") {
    const { emoji } = parsed;
    if (!isEmoji(emoji, MAX_EMOJI_CHARS)) return null;
    return { type: "data-rin-reaction", data: { emoji } };
  }

  const { mode, reading, meanings } = parsed;
  const trajectoryId = nullableId(parsed.trajectory_id, MAX_ID_CHARS);
  const reactionToken = nullableId(parsed.reaction_token, MAX_TOKEN_CHARS);
  if (trajectoryId === undefined || reactionToken === undefined) return null;
  if (mode !== "reading" && mode !== "no_reading") return null;
  if (reading !== null && reading !== undefined && typeof reading !== "string")
    return null;
  if (!Array.isArray(meanings)) return null;
  const clean: ReactionMeaning[] = [];
  for (const m of meanings) {
    if (
      !isObject(m) ||
      typeof m.text !== "string" ||
      typeof m.tone !== "string"
    )
      return null;
    clean.push({ text: m.text, tone: m.tone });
  }
  return {
    type: "data-reaction-reading",
    data: {
      trajectoryId,
      reactionToken,
      mode,
      reading: reading ?? null,
      meanings: clean,
    },
  };
}

/** The part that tells the chat which answer a reaction belongs to; null when the engine sent no token. */
export function trajectoryPart(final: {
  trajectory_id?: string;
  reaction_token?: string | null;
}): TrajectoryPart | null {
  const { trajectory_id: id, reaction_token: token } = final;
  if (typeof id !== "string" || !id || typeof token !== "string" || !token)
    return null;
  return {
    type: "data-trajectory",
    data: { trajectoryId: id, reactionToken: token },
  };
}
