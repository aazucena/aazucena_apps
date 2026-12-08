// Same five replacements renderMarkdown makes on text, so a quote compares equal to rendered HTML.
function escapeText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const MARK_CLASS =
  "bg-transparent text-inherit underline decoration-dotted decoration-warning underline-offset-4";

/**
 * Wraps the first occurrence of each quote that lies in text (not inside a tag) in a <mark>.
 * The quote is escaped before it is searched for or written, so no quote text reaches the HTML raw.
 * Quotes with no such occurrence come back as `unmatched`.
 */
export function markFlaggedClaims(
  html: string,
  quotes: string[],
): { html: string; unmatched: string[] } {
  // Odd indexes are tags, even indexes are text between them.
  const segments = html.split(/(<[^>]*>)/);
  const unmatched: string[] = [];

  for (const quote of quotes) {
    const needle = escapeText(quote);
    let found = false;
    if (needle) {
      for (let i = 0; i < segments.length; i += 2) {
        const at = segments[i]!.indexOf(needle);
        if (at === -1) continue;
        const seg = segments[i]!;
        segments[i] =
          seg.slice(0, at) +
          `<mark data-flag title="Not in the record" class="${MARK_CLASS}">${needle}</mark>` +
          seg.slice(at + needle.length);
        // Re-split so the new <mark> tags sit at odd indexes and are never searched inside.
        const next = segments.join("").split(/(<[^>]*>)/);
        segments.length = 0;
        segments.push(...next);
        found = true;
        break;
      }
    }
    if (!found) unmatched.push(quote);
  }
  return { html: segments.join(""), unmatched };
}
