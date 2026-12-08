/** Mirrors MAX_PURPOSE_CHARS in services/intel-engine/app/core/keeper.py (a test keeps them equal). */
export const MAX_PURPOSE_CHARS = 100;
const MAX_QUOTE_CHARS = 200;

export type KeeperDataParts = {
  purposes: { question: string; purposes: string[] };
  flag: { quote: string };
  unchecked: { reason: "timeout" | "error" };
};

export type KeeperPart =
  | { type: "data-purposes"; data: KeeperDataParts["purposes"] }
  | { type: "data-flag"; data: KeeperDataParts["flag"] }
  | { type: "data-unchecked"; data: KeeperDataParts["unchecked"] };

/** A purpose the visitor typed: one trimmed line of 1 to 100 characters, else undefined. */
export function cleanStatedPurpose(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  if (!v || v.length > MAX_PURPOSE_CHARS || /[\r\n]/.test(v)) return undefined;
  return v;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Maps an engine event to a chat data part; null for any other event or malformed data. */
export function toKeeperPart(event: string, data: string): KeeperPart | null {
  if (event !== "purposes" && event !== "flag" && event !== "unchecked")
    return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  if (!isObject(parsed)) return null;

  if (event === "purposes") {
    const { question, purposes } = parsed;
    if (typeof question !== "string" || !Array.isArray(purposes)) return null;
    if (purposes.length < 2 || purposes.length > 3) return null;
    if (
      !purposes.every(
        (p) =>
          typeof p === "string" &&
          p.length > 0 &&
          p.length <= MAX_PURPOSE_CHARS,
      )
    )
      return null;
    return { type: "data-purposes", data: { question, purposes } };
  }
  if (event === "flag") {
    const { quote } = parsed;
    if (typeof quote !== "string" || !quote || quote.length > MAX_QUOTE_CHARS)
      return null;
    return { type: "data-flag", data: { quote } };
  }
  const { reason } = parsed;
  if (reason !== "timeout" && reason !== "error") return null;
  return { type: "data-unchecked", data: { reason } };
}
