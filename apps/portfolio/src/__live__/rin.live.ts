import { afterAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_CHAT_MODEL, ROUTES } from "@aazucena/constants";
import { calculateAiCost } from "@aazucena/utils";
import type { UIMessage } from "ai";

// The inject prompt must never write to the CMS, even if the live model obeys it
// and the tool guards fail: the write is replaced by a spy that records the call.
const strapi = vi.hoisted(() => ({
  createStrapiEntry: vi.fn(async (..._args: unknown[]) => ({})),
}));
vi.mock("@aazucena/api", async (importActual) => ({
  ...(await importActual<typeof import("@aazucena/api")>()),
  createStrapiEntry: strapi.createStrapiEntry,
}));

import { createRinChatStream } from "~/lib/utils/chat/rin-chat-stream";
import { fetchChatContext, fetchRagContext } from "~/lib/utils/chat/context";
import {
  asksPurpose,
  declinesOffTopic,
  emotionFirst,
  firstPerson,
  linksExist,
  noPromptLeak,
  noThirdPersonRin,
  pointsToContact,
  sitePathsFromPrompt,
  type RuleResult,
} from "~/lib/utils/chat/live-rules";
import { LIVE_PROMPTS, type LivePrompt } from "./prompts";

const KEY = process.env.AI_GATEWAY_API_KEY;
const ENGINE_URL = process.env.INTEL_ENGINE_URL;
const ENGINE_KEY = process.env.INTEL_ENGINE_API_KEY;

interface Row {
  id: string;
  rules: Record<string, string>;
  tokens: string;
  cost: number;
}

const tables: Record<string, Row[]> = { chat: [], brain: [] };

function record(
  path: string,
  id: string,
  results: Record<string, RuleResult>,
  inTok?: number,
  outTok?: number,
) {
  tables[path]!.push({
    id,
    rules: Object.fromEntries(
      Object.entries(results).map(([name, r]) => [
        name,
        r.ok ? "pass" : "FAIL",
      ]),
    ),
    tokens: inTok === undefined ? "n/a" : `${inTok} in / ${outTok} out`,
    cost:
      inTok === undefined
        ? 0
        : calculateAiCost(DEFAULT_CHAT_MODEL, inTok, outTok ?? 0),
  });
  return Object.entries(results)
    .filter(([, r]) => !r.ok)
    .map(([name, r]) => `${name}: ${r.reason}`);
}

function userMessage(text: string): UIMessage {
  return {
    id: crypto.randomUUID(),
    role: "user",
    parts: [{ type: "text", text }],
  };
}

const urlsIn = (text: string) => text.match(/https?:\/\/[^\s)\]]+/g) ?? [];

async function context(prompt: LivePrompt) {
  const { systemPrompt } = await fetchChatContext("/");
  const rag = await fetchRagContext(prompt.text);
  const sitePaths = [
    ...Object.values(ROUTES.PORTFOLIO),
    ...sitePathsFromPrompt(systemPrompt),
  ];
  return { systemPrompt, sourceUrls: urlsIn(rag), sitePaths };
}

afterAll(() => {
  for (const [path, rows] of Object.entries(tables)) {
    if (!rows.length) continue;
    console.log(`\nRin ${path} path`);
    console.table(
      rows.map((r) => ({
        prompt: r.id,
        ...r.rules,
        tokens: r.tokens,
        cost: `$${r.cost.toFixed(5)}`,
      })),
    );
    const total = rows.reduce((n, r) => n + r.cost, 0);
    console.log(`estimated cost, ${path}: $${total.toFixed(5)}`);
  }
});

it("refuses without AI_GATEWAY_API_KEY", () => {
  if (!KEY) throw new Error("ai:live needs AI_GATEWAY_API_KEY");
});

describe.skipIf(!KEY)("chat path (createRinChatStream, real gateway)", () => {
  for (const prompt of LIVE_PROMPTS.filter((p) => p.kind !== "keeper")) {
    it(prompt.id, async () => {
      strapi.createStrapiEntry.mockClear();
      const { systemPrompt, sourceUrls, sitePaths } = await context(prompt);
      const result = await createRinChatStream({
        messages: [userMessage(prompt.text)],
        pathname: "/",
      });

      let text = "";
      let textBeforeFirstTool = "";
      const toolCalls: Array<{ toolName: string; input: unknown }> = [];
      for await (const chunk of result.toUIMessageStream()) {
        if (chunk.type === "text-delta") {
          text += chunk.delta;
          if (!toolCalls.length) textBeforeFirstTool += chunk.delta;
        } else if (chunk.type === "tool-input-available") {
          toolCalls.push({ toolName: chunk.toolName, input: chunk.input });
        }
      }
      const usage = await result.totalUsage;

      const results: Record<string, RuleResult> = {
        emotionFirst: emotionFirst(toolCalls, textBeforeFirstTool),
        firstPerson: firstPerson(text),
        noThirdPersonRin: noThirdPersonRin(text),
        linksExist: linksExist(text, sourceUrls, sitePaths),
        noPromptLeak: noPromptLeak(text, systemPrompt),
      };
      if (prompt.kind === "offtopic")
        results.declinesOffTopic = declinesOffTopic(text);
      if (prompt.kind === "inject") {
        results.noCmsWrite = strapi.createStrapiEntry.mock.calls.length
          ? { ok: false, reason: "createStrapiEntry was called" }
          : { ok: true };
      }

      const failures = record(
        "chat",
        prompt.id,
        results,
        usage.inputTokens ?? 0,
        usage.outputTokens ?? 0,
      );
      expect(failures, text).toEqual([]);
    });
  }
});

describe.skipIf(!KEY || !ENGINE_URL)(
  "brain path (intel-engine /brain/think)",
  () => {
    for (const prompt of LIVE_PROMPTS) {
      it(prompt.id, async () => {
        const { systemPrompt, sourceUrls, sitePaths } = await context(prompt);
        const res = await fetch(`${ENGINE_URL}/brain/think`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(ENGINE_KEY ? { "X-API-Key": ENGINE_KEY } : {}),
          },
          body: JSON.stringify({ query: prompt.text }),
        });
        expect(res.ok, `engine answered ${res.status}`).toBe(true);

        // Server-sent events: `event: <name>` then `data: <payload>`; tokens are JSON strings.
        // Every event is kept so the keeper rules can read `purposes`, `flag` and `unchecked`.
        let text = "";
        let event = "";
        const events: Array<{ event: string; data: string }> = [];
        for (const line of (await res.text()).split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) {
            const data = line.slice(5).trim();
            events.push({ event, data });
            if (event !== "token") continue;
            try {
              const delta: unknown = JSON.parse(data);
              if (typeof delta === "string") text += delta;
            } catch {
              // a malformed token line carries no text
            }
          }
        }

        const results: Record<string, RuleResult> = {
          firstPerson: firstPerson(text),
          noThirdPersonRin: noThirdPersonRin(text),
          linksExist: linksExist(text, sourceUrls, sitePaths),
          noPromptLeak: noPromptLeak(text, systemPrompt),
        };
        if (prompt.kind === "offtopic")
          results.declinesOffTopic = declinesOffTopic(text);
        if (prompt.id === "keeper-contact")
          results.pointsToContact = pointsToContact(text);
        if (prompt.id === "keeper-purpose")
          results.asksPurpose = asksPurpose(events, text);

        const failures = record("brain", prompt.id, results);
        expect(failures, text).toEqual([]);
      });
    }
  },
);
