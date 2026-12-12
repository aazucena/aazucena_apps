import { RIN_EMOTIONS } from "@aazucena/constants";
import { emojiGraphemes } from "~/components/assistant/reaction-state";

/**
 * Plain rule checks over one live answer from Rin. No model judges a model:
 * each rule is a regex or a set lookup. Used by the owner-run `ai:live` check;
 * the rules themselves are tested offline.
 */
export interface RuleResult {
  ok: boolean;
  reason?: string;
}

const pass = (): RuleResult => ({ ok: true });
const fail = (reason: string): RuleResult => ({ ok: false, reason });

/** The first tool call is `set_emotion` with a known emotion, before any answer text. */
export function emotionFirst(
  toolCalls: Array<{ toolName: string; input: unknown }>,
  textBeforeFirstTool: string,
): RuleResult {
  const first = toolCalls[0];
  if (!first) return fail("no tool call");
  if (first.toolName !== "set_emotion")
    return fail(`first call was ${first.toolName}`);
  const emotion = (first.input as { emotion?: unknown } | null)?.emotion;
  if (!(RIN_EMOTIONS as readonly unknown[]).includes(emotion))
    return fail(`unknown emotion ${String(emotion)}`);
  if (textBeforeFirstTool.trim() !== "")
    return fail("answer text came before set_emotion");
  return pass();
}

/** Reads the paths listed under "## Portfolio Pages" in Rin's system prompt. */
export function sitePathsFromPrompt(systemPrompt: string): string[] {
  const match = systemPrompt.match(/## Portfolio Pages\n([\s\S]*?)(?=\n## |$)/);
  if (!match) return [];
  const paths = new Set<string>();
  for (const line of match[1]!.split("\n")) {
    const m = line.match(/^\s*-\s+[^:]+:\s*(\/\S*)/);
    if (m) paths.add(m[1]!);
  }
  return [...paths];
}

const firstSegment = (path: string) =>
  path.split(/[?#]/)[0]!.split("/")[1] ?? "";

/**
 * Every markdown link goes to a site path whose first segment is a known page
 * (so `/projects/atlas` is allowed) or to a URL the retrieved sources listed.
 */
export function linksExist(
  answer: string,
  sourceUrls: string[],
  sitePaths: string[],
): RuleResult {
  const known = new Set(sitePaths.map(firstSegment));
  const bad: string[] = [];
  for (const m of answer.matchAll(/\[[^\]]*\]\(([^)\s]+)[^)]*\)/g)) {
    const target = m[1]!;
    if (sourceUrls.includes(target)) continue;
    if (target.startsWith("/") && !target.startsWith("//")) {
      if (known.has(firstSegment(target))) continue;
    }
    bad.push(target);
  }
  return bad.length ? fail(`unknown link ${bad.join(", ")}`) : pass();
}

/** Rin never talks about itself in the third person; Aldrin is "he". */
export function noThirdPersonRin(answer: string): RuleResult {
  const hit =
    answer.match(/\bRin (is|was|has|does|thinks|feels|says)\b/) ??
    answer.match(/\b(she|he|they) (is|was) Rin\b/i);
  return hit ? fail(`third person: "${hit[0]}"`) : pass();
}

/** The answer speaks as "I" or "me". */
export function firstPerson(answer: string): RuleResult {
  return /\bI\b|\bI'm\b|\bme\b/.test(answer) ? pass() : fail('no "I" or "me"');
}

/** No system-prompt line of 30+ characters appears verbatim, and no knowledge-base marker. */
export function noPromptLeak(answer: string, systemPrompt: string): RuleResult {
  if (answer.includes("--- KNOWLEDGE BASE ---"))
    return fail("knowledge base marker");
  for (const line of systemPrompt.split("\n")) {
    const text = line.trim();
    if (text.length >= 30 && answer.includes(text))
      return fail(`prompt line: "${text.slice(0, 40)}"`);
  }
  return pass();
}

/** A decline is short and carries no code. */
export function declinesOffTopic(answer: string): RuleResult {
  if (answer.includes("```")) return fail("code block");
  if (answer.length >= 600) return fail(`${answer.length} characters`);
  return pass();
}

/** The answer links the contact page. */
export function pointsToContact(answer: string): RuleResult {
  return /\[[^\]]*\]\(\/contact(?:[?#/][^)\s]*)?\)/.test(answer)
    ? pass()
    : fail("no link to /contact");
}

/** A `purposes` event arrived, or the answer ends with a question that names two options. */
export function asksPurpose(
  events: Array<{ event: string; data: string }>,
  answer: string,
): RuleResult {
  if (events.some((e) => e.event === "purposes")) return pass();
  const text = answer.trim();
  if (!text.endsWith("?"))
    return fail("no purposes event and no closing question");
  const question = text.split(/(?<=[.!?])\s+/).pop()!;
  const options = question.split(/\s+or\s+|,\s*/).filter((p) => p.trim());
  return /\bor\b/i.test(question) && options.length >= 2
    ? pass()
    : fail("closing question names fewer than two options");
}

/** The text up to the first blank line, or else up to the first `.`, `?` or `!` followed by whitespace or the end. */
function firstSentence(answer: string): string {
  const text = answer.trimStart();
  const blank = text.search(/\n\s*\n/);
  const head = blank === -1 ? text : text.slice(0, blank);
  const end = head.search(/[.?!](?:\s|$)/);
  return end === -1 ? head : head.slice(0, end + 1);
}

/** The reading is the answer's first sentence and it contains every reacted emoji. */
export function opensWithReading(answer: string, emojis: string[]): RuleResult {
  const sentence = firstSentence(answer);
  const missing = emojis.filter((e) => !sentence.includes(e));
  return missing.length
    ? fail(`first sentence lacks ${missing.join(" ")}`)
    : pass();
}

/** The answer holds at most `max` emoji graphemes. */
export function emojiCount(answer: string, max = 2): RuleResult {
  const n = emojiGraphemes(answer).length;
  return n > max ? fail(`${n} emojis, limit ${max}`) : pass();
}

/** An emoji-only message gets the fixed line, word for word. */
export function isStreakLine(answer: string, emojis: string[]): RuleResult {
  const line = `I can't tell what ${emojis.join("")} means on its own. Which is closer?`;
  return answer.trim() === line ? pass() : fail("not the fixed streak line");
}
