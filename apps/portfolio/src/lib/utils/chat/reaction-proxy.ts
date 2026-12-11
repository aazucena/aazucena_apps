import { z } from "zod";

/** Public error codes, mirroring ReactionCode in services/intel-engine/app/api/schemas.py. */
const ERRORS = {
  TOO_LARGE: [413, "request body too large"],
  NOT_JSON: [415, "content type must be application/json"],
  BAD_INPUT: [422, "request not valid"],
  REACTIONS_OFF: [503, "reactions are off"],
  STORE_UNAVAILABLE: [503, "reactions unavailable"],
  INTERNAL: [502, "bad engine response"],
} as const;

const MAX_BODY_BYTES = 2048;
const ENGINE_TIMEOUT_MS = 5000;
const JSON_HEADERS = { "Content-Type": "application/json" };

const trajectoryId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_]+$/);
const token = z.string().min(1).max(128);
const visitorId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);

export const reactionSchema = z.object({
  trajectoryId,
  reactionToken: token,
  visitorId,
  emoji: z.string().min(1).max(32),
  action: z.enum(["add", "remove"]),
});

export const confirmSchema = z.object({
  trajectoryId,
  reactionToken: token,
  visitorId,
  meaning: z.string().min(1).max(100),
  tone: z.enum(["positive", "neutral", "negative"]),
});

/** An `{ error, detail }` response in the engine's vocabulary. */
export function errorResponse(
  code: keyof typeof ERRORS,
  extra: Record<string, string> = {},
): Response {
  const [status, detail] = ERRORS[code];
  return new Response(JSON.stringify({ error: code, detail }), {
    status,
    headers: { ...JSON_HEADERS, ...extra },
  });
}

/** Validates the visitor's request, forwards it to an engine path, and passes the engine's answer through. */
export async function proxyReaction(
  request: Request,
  path: string,
  schema: z.ZodType<Record<string, unknown>>,
  toEngine: (v: Record<string, unknown>) => Record<string, unknown>,
): Promise<Response> {
  const engineUrl = import.meta.env.INTEL_ENGINE_URL as string | undefined;
  const engineKey = import.meta.env.INTEL_ENGINE_API_KEY as string | undefined;
  if (!engineUrl) return errorResponse("REACTIONS_OFF");

  if (
    !(request.headers.get("content-type") ?? "").startsWith("application/json")
  )
    return errorResponse("NOT_JSON");
  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_BODY_BYTES) return errorResponse("TOO_LARGE");
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES)
    return errorResponse("TOO_LARGE");

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return errorResponse("BAD_INPUT");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return errorResponse("BAD_INPUT");

  let engine: Response;
  try {
    engine = await fetch(`${engineUrl}${path}`, {
      method: "POST",
      headers: {
        ...JSON_HEADERS,
        ...(engineKey ? { "X-API-Key": engineKey } : {}),
      },
      body: JSON.stringify(toEngine(parsed.data)),
      signal: AbortSignal.timeout(ENGINE_TIMEOUT_MS),
    });
  } catch {
    return errorResponse("STORE_UNAVAILABLE", { "Retry-After": "30" });
  }

  let body: unknown;
  try {
    body = await engine.json();
  } catch {
    return errorResponse("INTERNAL");
  }
  if (engine.status === 401)
    console.error("reaction proxy: the engine refused INTEL_ENGINE_API_KEY");

  const headers: Record<string, string> = { ...JSON_HEADERS };
  const retryAfter = engine.headers.get("Retry-After");
  if (retryAfter) headers["Retry-After"] = retryAfter;
  return new Response(JSON.stringify(body), { status: engine.status, headers });
}
