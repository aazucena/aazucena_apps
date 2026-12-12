/** Pure rules for visitor reactions; the engine's `apply_change` follows the same table. */

export type ReactionAction = "add" | "remove";

export const MAX_REACTIONS = 5;
const EXCERPT_LIMIT = 500;
const THUMBS = ["👍", "👎"];
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}{2}/u;
/** Skin tones, FE0F and joiners: the engine's _thumb_base strips the same set. */
const SKIN_TONES = new RegExp("[\\u{1F3FB}-\\u{1F3FF}]|\\uFE0F|\\u200D", "gu");

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

const graphemes = (text: string): string[] =>
  Array.from(segmenter.segment(text), (s) => s.segment);

/** The emoji graphemes in any text, in order. */
export const emojiGraphemes = (text: string): string[] =>
  graphemes(text).filter((g) => EMOJI.test(g));

export const thumbBase = (emoji: string): string =>
  emoji.replace(SKIN_TONES, "");

/** True for a thumb with or without a skin tone. */
export const isThumb = (emoji: string): boolean =>
  THUMBS.includes(thumbBase(emoji));

/** The emojis in a message of one to three emojis and nothing else; otherwise null. */
export function emojiOnly(text: string): string[] | null {
  const list = graphemes(text).filter((g) => g.trim() !== "");
  if (list.length < 1 || list.length > 3) return null;
  return list.every((g) => EMOJI.test(g)) ? list : null;
}

/** The emoji when the message is exactly one; Rin's chat shows it big. */
export function bigEmoji(text: string): string | null {
  const list = emojiOnly(text);
  return list && list.length === 1 ? list[0]! : null;
}

/** True when the last message is emoji-only and is the only one or follows another emoji-only message. */
export function emojiStreak(userTexts: string[]): boolean {
  const last = userTexts[userTexts.length - 1];
  if (last === undefined || !emojiOnly(last)) return false;
  if (userTexts.length === 1) return true;
  return emojiOnly(userTexts[userTexts.length - 2]!) !== null;
}

/** Adds or removes one reaction; a thumb replaces any other thumb; five at most. */
export function applyLocal(
  current: string[],
  emoji: string,
  action: ReactionAction,
): string[] | "cap" {
  if (action === "remove") return current.filter((e) => e !== emoji);
  if (current.includes(emoji)) return current;
  let kept = current;
  if (THUMBS.includes(thumbBase(emoji)))
    kept = current.filter((e) => !THUMBS.includes(thumbBase(e)));
  if (kept.length >= MAX_REACTIONS) return "cap";
  return [...kept, emoji];
}

/** The first 500 characters, cut between graphemes so no joiner or surrogate is left dangling. */
export function excerpt(text: string): string {
  if (text.length <= EXCERPT_LIMIT) return text;
  let out = "";
  for (const g of graphemes(text)) {
    if (out.length + g.length > EXCERPT_LIMIT) break;
    out += g;
  }
  return out;
}
