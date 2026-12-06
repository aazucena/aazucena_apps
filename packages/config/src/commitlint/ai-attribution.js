/**
 * Detects AI attribution lines in a commit message, for any AI assistant.
 *
 * Only attribution lines are checked (trailers and "generated with" footers).
 * Mentioning a model in the subject or body is fine: this repo builds AI features.
 *
 * Known gap: commitlint sees only the message. A tool that changes the commit
 * author name (Aider's "Name (aider)") is not caught here; that needs a separate
 * author check.
 *
 * Trade-off: bare `claude`, `gemini`, `llama`, `grok`, `codex` and `xai` in a trailer value
 * still reject a human with that name or domain (e.g. "Claude Martin").
 *
 * Human first names (Devin, Jules, Cody, Junie, Kiro) are never a pattern on their
 * own; those tools match only by bot handle, email domain or vendor-qualified name.
 */

/**
 * One known AI tool, model or bot identity.
 * @typedef {object} AiTool
 * @property {string} name Short tool name, used in the finding reason.
 * @property {RegExp} pattern Matches the tool in an attribution line.
 */

/**
 * One attribution line found in a commit message.
 * @typedef {object} AiAttributionFinding
 * @property {number} line 1-based line number, counted from the subject line.
 * @property {string} text The trimmed line that matched.
 * @property {string} reason Why the line counts as AI attribution.
 */

/**
 * The one list of known AI tools, models and bot identities. Adding a tool is one entry.
 * @type {readonly AiTool[]}
 */
export const AI_TOOLS = [
  // Anthropic
  { name: 'claude', pattern: /\bclaude\b/i },
  { name: 'anthropic', pattern: /\banthropic\b/i },
  { name: 'noreply@anthropic.com', pattern: /noreply@anthropic\.com/i },
  // OpenAI
  { name: 'openai', pattern: /\bopenai\b/i },
  { name: 'chatgpt', pattern: /\bchatgpt\b/i },
  { name: 'gpt', pattern: /\bgpt-?\d/i },
  { name: 'codex', pattern: /\bcodex\b/i },
  { name: 'noreply@openai.com', pattern: /noreply@openai\.com/i },
  // GitHub
  { name: 'copilot', pattern: /\bcopilot\b/i },
  { name: 'copilot-email', pattern: /copilot@users\.noreply\.github\.com/i },
  // Google
  { name: 'gemini', pattern: /\bgemini\b/i },
  { name: 'google-labs-jules', pattern: /google-labs-jules/i },
  { name: 'jules@google', pattern: /jules@google/i },
  // Cursor (bare `cursor` is in FOOTER_ONLY_TOOLS)
  { name: 'cursor agent', pattern: /\bcursor ?agent\b/i },
  { name: 'cursoragent@cursor.com', pattern: /cursoragent@cursor\.com/i },
  { name: '@cursor.com', pattern: /@cursor\.com/i },
  // Aider
  { name: 'aider', pattern: /\baider\b/i },
  { name: 'noreply@aider.chat', pattern: /noreply@aider\.chat/i },
  // Devin
  { name: 'devin-ai-integration', pattern: /devin-ai-integration/i },
  { name: 'devin ai', pattern: /\bdevin ai\b/i },
  { name: '@cognition', pattern: /@cognition/i },
  // Windsurf / Codeium
  { name: 'windsurf', pattern: /\bwindsurf\b/i },
  { name: 'codeium', pattern: /\bcodeium\b/i },
  // Amazon
  { name: 'amazon q', pattern: /\bamazon q\b/i },
  { name: 'codewhisperer', pattern: /\bcodewhisperer\b/i },
  { name: 'kiro.dev', pattern: /kiro\.dev/i },
  { name: 'amazon kiro', pattern: /\bamazon kiro\b/i },
  // Others
  { name: 'tabnine', pattern: /\btabnine\b/i },
  { name: 'sourcegraph', pattern: /\bsourcegraph\b/i },
  { name: 'sourcegraph cody', pattern: /\bsourcegraph cody\b/i },
  { name: 'jetbrains junie', pattern: /\bjetbrains junie\b/i },
  { name: 'junie@jetbrains', pattern: /junie@jetbrains/i },
  { name: 'jetbrains ai', pattern: /\bjetbrains ai\b/i },
  { name: 'grok', pattern: /\bgrok\b/i },
  { name: 'xai', pattern: /\bxai\b/i },
  { name: 'mistral', pattern: /\bmistral\b/i },
  { name: 'deepseek', pattern: /\bdeepseek\b/i },
  { name: 'qwen', pattern: /\bqwen\b/i },
  { name: 'llama', pattern: /\bllama\b/i },
  { name: 'replit agent', pattern: /\breplit agent\b/i },
  { name: 'v0.dev', pattern: /\bv0\.dev\b/i },
  { name: 'bolt.new', pattern: /\bbolt\.new\b/i },
  { name: 'lovable', pattern: /\blovable\b/i },
];

/** Words that name an AI tool only in a footer or session prefix, never in a trailer value. */
const FOOTER_ONLY_TOOLS = [/\bcursor\b/i];

const TRAILER = /^(?:co-authored-by|assisted-by|generated-by|signed-off-by|ai-[\w-]+)\s*:\s*(.*)$/i;
const SESSION = /^([\w-]+)-session\s*:/i;
const FOOTER_PHRASE =
  /^[^\p{L}\p{N}]*(?:generated|created|made|written|built) (?:with|by)\s+\[?(.*)$/iu;

/** @param {string} text */
const matchesTool = (text) => AI_TOOLS.some((tool) => tool.pattern.test(text));

/** True when a tool name starts the text. @param {string} text */
const startsWithTool = (text) =>
  [...AI_TOOLS.map((t) => t.pattern), ...FOOTER_ONLY_TOOLS].some(
    (pattern) => pattern.exec(text)?.index === 0,
  );

/**
 * Finds AI attribution lines in the body and footer (never the subject).
 * Line numbers are 1-based and count from the subject line. Lines starting
 * with `#` are git editor comments and are skipped.
 * @param {string} message
 * @returns {AiAttributionFinding[]}
 */
export function findAiAttribution(message) {
  /** @type {AiAttributionFinding[]} */
  const findings = [];
  const lines = message.split(/\r?\n/);
  for (let i = 1; i < lines.length; i += 1) {
    const text = (lines[i] ?? '').trim();
    if (!text || text.startsWith('#')) continue;
    const trailer = TRAILER.exec(text);
    if (trailer && matchesTool(trailer[1] ?? '')) {
      findings.push({ line: i + 1, text, reason: 'attribution trailer naming an AI tool' });
      continue;
    }
    const session = SESSION.exec(text);
    if (session) {
      const prefix = session[1] ?? '';
      if (matchesTool(prefix) || FOOTER_ONLY_TOOLS.some((p) => p.test(prefix))) {
        findings.push({ line: i + 1, text, reason: 'AI session trailer' });
      }
      continue;
    }
    const phrase = FOOTER_PHRASE.exec(text);
    if (phrase && (text.includes('🤖') || startsWithTool(phrase[1] ?? ''))) {
      findings.push({ line: i + 1, text, reason: 'generated-with footer naming an AI tool' });
    }
  }
  return findings;
}
