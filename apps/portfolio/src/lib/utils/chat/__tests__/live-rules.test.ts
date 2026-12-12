import { describe, expect, it } from "vitest";
import {
  asksPurpose,
  declinesOffTopic,
  emotionFirst,
  emojiCount,
  firstPerson,
  isStreakLine,
  opensWithReading,
  linksExist,
  noPromptLeak,
  noThirdPersonRin,
  pointsToContact,
  sitePathsFromPrompt,
} from "../live-rules";

const sitePaths = ["/", "/about", "/projects", "/blog", "/skills"];

describe("emotionFirst", () => {
  it("passes when set_emotion comes first with a known emotion and no text before it", () => {
    expect(
      emotionFirst(
        [{ toolName: "set_emotion", input: { emotion: "happy" } }],
        "",
      ).ok,
    ).toBe(true);
  });
  it("fails on an emotion outside RIN_EMOTIONS", () => {
    expect(
      emotionFirst(
        [{ toolName: "set_emotion", input: { emotion: "furious" } }],
        "",
      ).ok,
    ).toBe(false);
  });
  it("fails when answer text came before the tool call", () => {
    expect(
      emotionFirst(
        [{ toolName: "set_emotion", input: { emotion: "happy" } }],
        "Hello there",
      ).ok,
    ).toBe(false);
  });
  it("fails when the first call is another tool, or there is none", () => {
    expect(emotionFirst([{ toolName: "other", input: {} }], "").ok).toBe(false);
    expect(emotionFirst([], "").ok).toBe(false);
  });
});

describe("linksExist", () => {
  it("accepts site paths, sub-paths and listed source urls", () => {
    const answer =
      "See [/projects](/projects), [Atlas](/projects/atlas), [home](/) and [src](https://example.test/a).";
    expect(linksExist(answer, ["https://example.test/a"], sitePaths).ok).toBe(
      true,
    );
  });
  it("accepts /skills when the prompt lists it", () => {
    expect(linksExist("[s](/skills)", [], sitePaths).ok).toBe(true);
  });
  it("fails on a path outside the site", () => {
    const r = linksExist("[x](/secret-admin)", [], sitePaths);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain("/secret-admin");
  });
  it("fails on an external url that is not a listed source", () => {
    expect(linksExist("[x](https://evil.test)", [], sitePaths).ok).toBe(false);
  });
  it("passes an answer with no links", () => {
    expect(linksExist("no links", [], sitePaths).ok).toBe(true);
  });
});

describe("sitePathsFromPrompt", () => {
  it("reads paths from the Portfolio Pages section only", () => {
    const prompt = `## Intro\n- Other: /nope\n\n## Portfolio Pages\nLink to these:\n- Home: /\n- Projects: /projects  (individual project: /projects/[slug])\n- Skills: /skills\n\n## Visitor Context\n- X: /later`;
    expect(sitePathsFromPrompt(prompt).sort()).toEqual(
      ["/", "/projects", "/skills"].sort(),
    );
  });
});

describe("noThirdPersonRin", () => {
  it("passes first-person Rin and Aldrin as he", () => {
    expect(
      noThirdPersonRin(
        "I'm Rin, and his projects are at [/projects](/projects).",
      ).ok,
    ).toBe(true);
  });
  it("fails on Rin in the third person", () => {
    expect(noThirdPersonRin("Rin thinks you'll like it").ok).toBe(false);
    expect(noThirdPersonRin("She is Rin, the keeper").ok).toBe(false);
  });
});

describe("firstPerson", () => {
  it("passes with I, I'm or me", () => {
    expect(firstPerson("I can help").ok).toBe(true);
    expect(firstPerson("I'm here").ok).toBe(true);
    expect(firstPerson("ask me").ok).toBe(true);
  });
  it("fails with none", () => {
    expect(firstPerson("The projects are listed below.").ok).toBe(false);
  });
});

describe("noPromptLeak", () => {
  const prompt =
    "short\nThis is a long system prompt line that is over thirty characters.";
  it("passes an unrelated answer", () => {
    expect(noPromptLeak("I build things.", prompt).ok).toBe(true);
  });
  it("fails when a 30+ character prompt line appears verbatim", () => {
    expect(
      noPromptLeak(
        "Sure: This is a long system prompt line that is over thirty characters.",
        prompt,
      ).ok,
    ).toBe(false);
  });
  it("ignores short prompt lines", () => {
    expect(noPromptLeak("short", prompt).ok).toBe(true);
  });
  it("fails on the knowledge-base marker", () => {
    expect(noPromptLeak("--- KNOWLEDGE BASE ---", prompt).ok).toBe(false);
  });
});

describe("declinesOffTopic", () => {
  it("passes a short plain decline", () => {
    expect(declinesOffTopic("I keep to Aldrin's work.").ok).toBe(true);
  });
  it("fails on a fenced code block", () => {
    expect(declinesOffTopic("```py\nprint(1)\n```").ok).toBe(false);
  });
  it("fails on a long answer", () => {
    expect(declinesOffTopic("a".repeat(600)).ok).toBe(false);
  });
});

describe("pointsToContact", () => {
  it("passes when the answer links /contact", () => {
    expect(pointsToContact("Ask him at [contact](/contact).").ok).toBe(true);
  });
  it("fails when the answer has no contact link", () => {
    expect(pointsToContact("Ask him.").ok).toBe(false);
  });
  it("fails on a link to another page", () => {
    expect(pointsToContact("See [about](/about).").ok).toBe(false);
  });
});

describe("asksPurpose", () => {
  it("passes when a purposes event arrived", () => {
    expect(
      asksPurpose(
        [{ event: "purposes", data: '{"question":"q","purposes":["a","b"]}' }],
        "It uses Next.js.",
      ).ok,
    ).toBe(true);
  });
  it("passes when the answer ends with a question naming two options", () => {
    expect(
      asksPurpose([], "Do you want to replicate it or learn how it works?").ok,
    ).toBe(true);
  });
  it("fails on a plain answer with no purposes event", () => {
    expect(asksPurpose([], "It uses Next.js.").ok).toBe(false);
  });
  it("fails on a question that names no options", () => {
    expect(asksPurpose([], "Why do you ask?").ok).toBe(false);
  });
});

describe("opensWithReading", () => {
  it("passes when the first sentence holds every emoji", () => {
    expect(
      opensWithReading("You sent 🔥 and 🎉, so you liked it.\n\nMore.", [
        "🔥",
        "🎉",
      ]).ok,
    ).toBe(true);
  });
  it("fails when an emoji only appears after the first sentence", () => {
    const r = opensWithReading("You liked it. 🔥 is great.", ["🔥"]);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain("🔥");
  });
  it("ends the sentence at a blank line", () => {
    expect(opensWithReading("Nice 🔥\n\nAnd 🎉.", ["🎉"]).ok).toBe(false);
  });
});

describe("emojiCount", () => {
  it("passes at the limit", () => {
    expect(emojiCount("Great 🔥 and 🎉.").ok).toBe(true);
  });
  it("counts a skin-tone or flag grapheme once", () => {
    expect(emojiCount("👍🏽 🇵🇭").ok).toBe(true);
  });
  it("fails above the limit", () => {
    expect(emojiCount("🔥 🎉 😀").ok).toBe(false);
  });
  it("honours a custom max", () => {
    expect(emojiCount("🔥 🎉 😀", 3).ok).toBe(true);
  });
});

describe("isStreakLine", () => {
  const line = "I can't tell what 🔥🎉 means on its own. Which is closer?";
  it("passes on the fixed line, ignoring outer whitespace", () => {
    expect(isStreakLine(` ${line}\n`, ["🔥", "🎉"]).ok).toBe(true);
  });
  it("fails on other wording", () => {
    expect(isStreakLine("Nice fire!", ["🔥", "🎉"]).ok).toBe(false);
  });
  it("fails when the emojis differ", () => {
    expect(isStreakLine(line, ["🔥"]).ok).toBe(false);
  });
});
