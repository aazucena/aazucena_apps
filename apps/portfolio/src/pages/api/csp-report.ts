import type { APIRoute } from "astro";
import * as Sentry from "@sentry/astro";

export const prerender = false;

/** Reports are a few hundred bytes; anything larger is not a CSP report. */
const MAX_BODY_BYTES = 16 * 1024;

interface Violation {
  directive: string;
  blocked: string;
  document: string;
}

/** Keeps scheme, host and path. Query strings and fragments can carry tokens. */
function stripQuery(value: unknown): string {
  if (typeof value !== "string" || value === "") return "unknown";
  const cut = value.search(/[?#]/);
  return (cut === -1 ? value : value.slice(0, cut)).slice(0, 300);
}

function field(source: Record<string, unknown>, ...names: string[]): unknown {
  for (const name of names) if (name in source) return source[name];
  return undefined;
}

/** Reads the legacy `report-uri` shape and the Reporting API array. */
function summarize(parsed: unknown): Violation | null {
  let report: unknown = parsed;
  if (Array.isArray(parsed)) {
    report = (parsed[0] as { body?: unknown } | undefined)?.body;
  } else if (
    typeof parsed === "object" &&
    parsed !== null &&
    "csp-report" in parsed
  ) {
    report = (parsed as Record<string, unknown>)["csp-report"];
  }
  if (typeof report !== "object" || report === null) return null;
  const source = report as Record<string, unknown>;
  const directive = field(
    source,
    "violated-directive",
    "effectiveDirective",
    "effective-directive",
  );
  if (typeof directive !== "string") return null;
  return {
    directive: directive.slice(0, 100),
    blocked: stripQuery(field(source, "blocked-uri", "blockedURL")),
    document: stripQuery(field(source, "document-uri", "documentURL")),
  };
}

/** Reads the body up to the cap; returns null when it is larger. Never buffers past the cap. */
async function readCapped(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export const POST: APIRoute = async ({ request }) => {
  // Fast path; the header can lie or be absent, so the stream is capped too.
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return new Response(null, { status: 413 });

  const text = await readCapped(request);
  if (text === null) return new Response(null, { status: 413 });

  let violation: Violation | null = null;
  try {
    violation = summarize(JSON.parse(text));
  } catch {
    violation = null;
  }
  if (!violation) return new Response(null, { status: 400 });

  Sentry.withScope((scope) => {
    scope.setTag("csp.directive", violation.directive);
    scope.setContext("csp", { ...violation });
    Sentry.captureMessage(
      `CSP report-only: ${violation.directive} blocked ${violation.blocked} on ${violation.document}`,
      "warning",
    );
  });
  return new Response(null, { status: 204 });
};

export const ALL: APIRoute = () =>
  new Response(null, { status: 405, headers: { Allow: "POST" } });
