import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { checkReply } from "./check-reply";
import type { GenieLevel, GenieReply } from "./types";

// Spec: ai-edit-pipeline, task 1.5. Requirements 3.1, 3.3, 3.12, 5.1, 5.9 (design C6).
const OPS_MAX = SCHEMA_LIMITS.opsPerEditMax;
const CARRIED = 2;

const setTitle = (value = "Boo"): unknown => ({ type: "set", path: ["title"], value });
const switchTemplate = (): unknown => ({ type: "switch_template", templateId: "crypt-crawler" });
const compose = (): unknown => ({ type: "compose", recipe: {} });
const sets = (n: number): unknown[] => Array.from({ length: n }, () => setTitle());

const reply = (
  level: GenieLevel,
  ops: readonly unknown[],
  refusal: GenieReply["refusal"] = null,
  say = "Done!",
): GenieReply => ({ level, ops: [...ops], say, refusal });

const codesOf = (r: GenieReply, askedMax: GenieLevel): string[] => {
  const result = checkReply(r, askedMax);
  if (result.ok) throw new Error(`expected an error, got ${JSON.stringify(result.value)}`);
  return result.error.map((e) => e.code);
};

describe("checkReply: accepted replies", () => {
  it("accepts level 1 set ops and returns the ops unchanged, in order", () => {
    const ops = [setTitle("A"), setTitle("B")];
    const result = checkReply(reply(1, ops), 1);
    expect(result).toEqual({ ok: true, value: { kind: "ops", level: 1, ops } });
  });

  it("accepts a level 2 reply that starts with switch_template", () => {
    const ops = [switchTemplate(), setTitle()];
    const result = checkReply(reply(2, ops), 2);
    expect(result).toEqual({ ok: true, value: { kind: "ops", level: 2, ops } });
  });

  it("accepts a level 3 reply that starts with compose", () => {
    const ops = [compose(), setTitle()];
    const result = checkReply(reply(3, ops), 3);
    expect(result).toEqual({ ok: true, value: { kind: "ops", level: 3, ops } });
  });

  it("reports the level the reply declared, which may be below the allowed level", () => {
    const result = checkReply(reply(1, [setTitle()]), 3);
    expect(result.ok && result.value.kind === "ops" && result.value.level).toBe(1);
  });

  it("accepts a reply whose level equals the allowed level and one below it", () => {
    expect(checkReply(reply(2, [switchTemplate()]), 3).ok).toBe(true);
    expect(checkReply(reply(2, [switchTemplate()]), 2).ok).toBe(true);
  });
});

describe("checkReply: level above the allowed level (R3.3)", () => {
  it("rejects level 2 when level 1 is the maximum", () => {
    expect(codesOf(reply(2, [switchTemplate()]), 1)).toContain("level_not_allowed");
  });

  it("rejects level 3 when level 2 is the maximum", () => {
    expect(codesOf(reply(3, [compose()]), 2)).toContain("level_not_allowed");
  });

  it("checks the level before the refusal, so a refusal at a too-high level is rejected", () => {
    const refusal = { reason: "Too grand", offer: "Try a small wish" };
    expect(codesOf(reply(3, [], refusal), 2)).toContain("level_not_allowed");
  });
});

describe("checkReply: refusals (R5.1, R5.9)", () => {
  it("returns the refusal with its reason and offer", () => {
    const refusal = { reason: "No 3D here", offer: "Try a maze?" };
    const result = checkReply(reply(1, [], refusal), 3);
    expect(result).toEqual({
      ok: true,
      value: { kind: "refusal", reason: "No 3D here", offer: "Try a maze?" },
    });
  });

  it("discards ops that arrive together with a refusal", () => {
    const refusal = { reason: "Not that one", offer: "Something spooky?" };
    const result = checkReply(reply(1, [setTitle(), setTitle()], refusal), 1);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.kind).toBe("refusal");
    expect(result.value).not.toHaveProperty("ops");
  });

  it("returns a refusal even when the carried ops would be malformed", () => {
    const refusal = { reason: "Nope", offer: "Maybe a ghost?" };
    expect(checkReply(reply(1, [null, 7, "x"], refusal), 1).ok).toBe(true);
  });
});

describe("checkReply: empty replies", () => {
  it("rejects empty ops with no refusal as empty_reply", () => {
    expect(codesOf(reply(1, []), 3)).toContain("empty_reply");
  });
});

describe("checkReply: ops cap (R3.1)", () => {
  it("accepts exactly opsPerEditMax ops at level 1", () => {
    expect(checkReply(reply(1, sets(OPS_MAX)), 1).ok).toBe(true);
  });

  it("rejects more than opsPerEditMax ops with limit_ops_per_edit_max", () => {
    expect(codesOf(reply(1, sets(OPS_MAX + 1)), 1)).toContain("limit_ops_per_edit_max");
  });

  it("leaves room for the carried ops when the reply starts with switch_template", () => {
    const fits = [switchTemplate(), ...sets(OPS_MAX - CARRIED - 1)];
    expect(fits).toHaveLength(OPS_MAX - CARRIED);
    expect(checkReply(reply(2, fits), 2).ok).toBe(true);
    const tooMany = [switchTemplate(), ...sets(OPS_MAX - CARRIED)];
    expect(codesOf(reply(2, tooMany), 2)).toContain("limit_ops_per_edit_max");
  });

  it("allows opsPerEditMax ops when the reply starts with compose, since nothing is inserted", () => {
    const full = [compose(), ...sets(OPS_MAX - 1)];
    expect(full).toHaveLength(OPS_MAX);
    expect(checkReply(reply(3, full), 3).ok).toBe(true);
  });
});

describe("checkReply: level and op types agree (R3.1, R3.12)", () => {
  it("rejects a start op in a level 1 reply", () => {
    expect(codesOf(reply(1, [switchTemplate()]), 3)).toContain("level_ops_mismatch");
    expect(codesOf(reply(1, [compose()]), 3)).toContain("level_ops_mismatch");
  });

  it("rejects a level 2 reply that does not start with switch_template", () => {
    expect(codesOf(reply(2, [setTitle()]), 3)).toContain("level_ops_mismatch");
  });

  it("rejects compose in a level 2 reply and switch_template in a level 3 reply", () => {
    expect(codesOf(reply(2, [compose()]), 3)).toContain("level_ops_mismatch");
    expect(codesOf(reply(3, [switchTemplate()]), 3)).toContain("level_ops_mismatch");
  });

  it("rejects a level 3 reply that does not start with compose", () => {
    expect(codesOf(reply(3, [setTitle()]), 3)).toContain("level_ops_mismatch");
  });

  it("rejects a start op anywhere but the first index", () => {
    expect(codesOf(reply(2, [switchTemplate(), switchTemplate()]), 2)).toContain(
      "level_ops_mismatch",
    );
    expect(codesOf(reply(2, [switchTemplate(), setTitle(), switchTemplate()]), 2)).toContain(
      "level_ops_mismatch",
    );
    expect(codesOf(reply(3, [compose(), compose()]), 3)).toContain("level_ops_mismatch");
    expect(codesOf(reply(3, [compose(), switchTemplate()]), 3)).toContain("level_ops_mismatch");
    expect(codesOf(reply(1, [setTitle(), setTitle(), compose()]), 1)).toContain(
      "level_ops_mismatch",
    );
  });
});

describe("checkReply: hostile input", () => {
  it("does not throw on non-object ops, and returns errors or ok as a result value", () => {
    const hostile: unknown[][] = [
      [null],
      [undefined, 5, "x"],
      [[], {}],
      [{ type: 5 }],
      [{ type: { toString: 1 } }],
    ];
    for (const ops of hostile) {
      for (const level of [1, 2, 3] as const) {
        expect(() => checkReply(reply(level, ops), 3)).not.toThrow();
      }
    }
  });

  it("reports every error with a path array", () => {
    const result = checkReply(reply(2, [setTitle()]), 3);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.length).toBeGreaterThan(0);
    for (const error of result.error) expect(Array.isArray(error.path)).toBe(true);
  });
});
