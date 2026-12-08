import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_PURPOSE_CHARS,
  cleanStatedPurpose,
  toKeeperPart,
} from "../keeper-parts";

describe("cleanStatedPurpose", () => {
  it("accepts a short line", () => {
    expect(cleanStatedPurpose("curious")).toBe("curious");
    expect(cleanStatedPurpose("  curious  ")).toBe("curious");
  });
  it("rejects empty, long, multi-line and non-string values", () => {
    expect(cleanStatedPurpose("")).toBeUndefined();
    expect(cleanStatedPurpose("a".repeat(101))).toBeUndefined();
    expect(cleanStatedPurpose("a\nb")).toBeUndefined();
    expect(cleanStatedPurpose(5)).toBeUndefined();
  });
});

describe("toKeeperPart", () => {
  it("maps purposes", () => {
    const data = { question: "q", purposes: ["a", "b"] };
    expect(toKeeperPart("purposes", JSON.stringify(data))).toEqual({
      type: "data-purposes",
      data,
    });
  });
  it("maps flag", () => {
    expect(toKeeperPart("flag", '{"quote":"x"}')).toEqual({
      type: "data-flag",
      data: { quote: "x" },
    });
  });
  it("maps unchecked", () => {
    expect(toKeeperPart("unchecked", '{"reason":"timeout"}')).toEqual({
      type: "data-unchecked",
      data: { reason: "timeout" },
    });
  });
  it("returns null for anything else", () => {
    expect(toKeeperPart("node_start", "a")).toBeNull();
    expect(toKeeperPart("flag", "{bad")).toBeNull();
    expect(
      toKeeperPart(
        "purposes",
        JSON.stringify({ question: "q", purposes: ["a"] }),
      ),
    ).toBeNull();
    expect(
      toKeeperPart("flag", JSON.stringify({ quote: "a".repeat(201) })),
    ).toBeNull();
    expect(toKeeperPart("unchecked", '{"reason":"nope"}')).toBeNull();
  });
});

describe("MAX_PURPOSE_CHARS", () => {
  it("equals the engine's value", () => {
    const py = readFileSync(
      resolve(
        __dirname,
        "../../../../../../../services/intel-engine/app/core/keeper.py",
      ),
      "utf8",
    );
    const m = /^MAX_PURPOSE_CHARS\s*=\s*(\d+)/m.exec(py);
    expect(MAX_PURPOSE_CHARS).toBe(Number(m![1]));
  });
});
