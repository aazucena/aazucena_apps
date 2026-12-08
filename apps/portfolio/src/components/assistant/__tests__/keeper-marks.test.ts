import { describe, expect, it } from "vitest";
import { markFlaggedClaims } from "../keeper-marks";

const MARK_CLASS =
  "bg-transparent text-inherit underline decoration-dotted decoration-warning underline-offset-4";
const MARK = (t: string) =>
  `<mark data-flag title="Not in the record" class="${MARK_CLASS}">${t}<span class="sr-only"> (not in the record)</span></mark>`;

describe("markFlaggedClaims", () => {
  it("wraps a plain match", () => {
    const r = markFlaggedClaims("<p>He built a rocket.</p>", [
      "built a rocket",
    ]);
    expect(r.html).toBe(`<p>He ${MARK("built a rocket")}.</p>`);
    expect(r.unmatched).toEqual([]);
  });

  it("matches the escaped text of a quote with markup characters", () => {
    const html = "<p>Use &lt;b&gt; &amp; &quot;x&quot; here</p>";
    const r = markFlaggedClaims(html, ['<b> & "x"']);
    expect(r.html).toContain(MARK("&lt;b&gt; &amp; &quot;x&quot;"));
    expect(r.html).not.toContain("<b>");
    expect(r.unmatched).toEqual([]);
  });

  it("wraps only the first occurrence", () => {
    const r = markFlaggedClaims("<p>cat and cat</p>", ["cat"]);
    expect(r.html.match(/<mark/g)).toHaveLength(1);
    expect(r.html).toBe(`<p>${MARK("cat")} and cat</p>`);
  });

  it("leaves a quote that appears only inside a tag unmatched", () => {
    const html = '<p><a href="https://x.dev/secret">link</a></p>';
    const r = markFlaggedClaims(html, ["secret"]);
    expect(r.html).toBe(html);
    expect(r.unmatched).toEqual(["secret"]);
  });

  it("returns an absent quote as unmatched", () => {
    const r = markFlaggedClaims("<p>hello</p>", ["nope"]);
    expect(r.html).toBe("<p>hello</p>");
    expect(r.unmatched).toEqual(["nope"]);
  });

  it("returns the input unchanged for an empty list", () => {
    expect(markFlaggedClaims("<p>hi</p>", [])).toEqual({
      html: "<p>hi</p>",
      unmatched: [],
    });
  });

  it("does not nest marks when one quote contains another", () => {
    const r = markFlaggedClaims("<p>He won a Nobel.</p>", [
      "won a Nobel",
      "Nobel",
    ]);
    expect(r.html).toBe(`<p>He ${MARK("won a Nobel")}.</p>`);
    expect(r.html.match(/<mark/g)).toHaveLength(1);
    expect(r.unmatched).toEqual(["Nobel"]);
  });

  it("still marks a later occurrence outside an existing mark", () => {
    const r = markFlaggedClaims("<p>won a Nobel, then Nobel again</p>", [
      "won a Nobel",
      "Nobel",
    ]);
    expect(r.html).toBe(
      `<p>${MARK("won a Nobel")}, then ${MARK("Nobel")} again</p>`,
    );
    expect(r.unmatched).toEqual([]);
  });

  it("does not match the screen-reader suffix as answer text", () => {
    const r = markFlaggedClaims("<p>He won.</p>", ["won", "not in the record"]);
    expect(r.html).toBe(`<p>He ${MARK("won")}.</p>`);
    expect(r.unmatched).toEqual(["not in the record"]);
  });
});
