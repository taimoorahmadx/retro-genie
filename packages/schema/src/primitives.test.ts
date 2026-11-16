// Pins the id, templateId, text, and intIn primitives and the code each failure carries in
// issues[0].message (design "Primitives").
// Spec: game-schema-and-template-system, task 2.4. Requirements 3.4, 3.5, 3.7, 3.9.
import { GLYPHS } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import { LIMIT_CODES, SCHEMA_LIMITS } from "./limits";
import { id, intIn, templateId, text } from "./primitives";

type Parser = {
  safeParse(v: unknown): { success: boolean; error?: { issues: { message: string }[] } };
};

function failCode(schema: Parser, value: unknown): string | undefined {
  const r = schema.safeParse(value);
  expect(r.success, `expected failure for ${String(value)}`).toBe(false);
  return r.error?.issues[0]?.message;
}

function accepts(schema: Parser, value: unknown): boolean {
  return schema.safeParse(value).success;
}

const NON_STRINGS: readonly unknown[] = [undefined, null, 5, true, {}, [], ["a"]];

describe("id()", () => {
  const schema = id();

  it("accepts the boundaries: 1 character and idLengthMax characters", () => {
    expect(accepts(schema, "a")).toBe(true);
    expect(accepts(schema, "a".repeat(SCHEMA_LIMITS.idLengthMax))).toBe(true);
    expect(SCHEMA_LIMITS.idLengthMax).toBe(24);
  });

  it("accepts digits and single underscores", () => {
    for (const v of ["a1", "a_b", "ghost_2", "a1_b2_c3", "z9"]) {
      expect(accepts(schema, v), v).toBe(true);
    }
  });

  it("returns the input unchanged", () => {
    const r = schema.safeParse("ghost_2");
    expect(r.success && r.data).toBe("ghost_2");
  });

  it("rejects malformed ids with bad_id", () => {
    for (const v of ["", "A", "Abc", "aB", "1a", "_a", "a_", "a__b", "a-b", "a b", "a.b", "é"]) {
      expect(failCode(schema, v), JSON.stringify(v)).toBe("bad_id");
    }
  });

  it("rejects a pattern-valid id of 25 characters with limit_id_length_max", () => {
    const long = "a".repeat(SCHEMA_LIMITS.idLengthMax + 1);
    expect(long).toHaveLength(25);
    expect(failCode(schema, long)).toBe(LIMIT_CODES.idLengthMax);
    expect(failCode(schema, long)).toBe("limit_id_length_max");
    const withUnderscores = `${"ab_".repeat(8)}a`;
    expect(withUnderscores).toHaveLength(25);
    expect(failCode(schema, withUnderscores)).toBe("limit_id_length_max");
  });

  it("rejects non-string input", () => {
    for (const v of NON_STRINGS) {
      expect(schema.safeParse(v).success).toBe(false);
    }
  });
});

describe("templateId()", () => {
  const schema = templateId();

  it("accepts the boundaries: 1 character and idLengthMax characters", () => {
    expect(accepts(schema, "a")).toBe(true);
    expect(accepts(schema, "a".repeat(SCHEMA_LIMITS.idLengthMax))).toBe(true);
  });

  it("accepts digits and single hyphens", () => {
    for (const v of ["a1", "a-b", "haunted-forest-runner", "cat-pizza-race", "a1-b2"]) {
      expect(accepts(schema, v), v).toBe(true);
    }
  });

  it("returns the input unchanged", () => {
    const r = schema.safeParse("crypt-crawler");
    expect(r.success && r.data).toBe("crypt-crawler");
  });

  it("rejects malformed ids with bad_template_id, including underscore", () => {
    for (const v of ["", "A", "Abc", "1a", "-a", "a-", "a--b", "a_b", "a b", "a.b"]) {
      expect(failCode(schema, v), JSON.stringify(v)).toBe("bad_template_id");
    }
  });

  it("gives bad_template_id for a pattern-valid id over idLengthMax", () => {
    expect(failCode(schema, "a".repeat(SCHEMA_LIMITS.idLengthMax + 1))).toBe("bad_template_id");
    expect(failCode(schema, `${"ab-".repeat(8)}a`)).toBe("bad_template_id");
  });

  it("rejects non-string input", () => {
    for (const v of NON_STRINGS) {
      expect(schema.safeParse(v).success).toBe(false);
    }
  });
});

describe("text(max, limitName?)", () => {
  it("accepts 1 character and exactly max characters", () => {
    const schema = text(5);
    expect(accepts(schema, "a")).toBe(true);
    expect(accepts(schema, "hello")).toBe(true);
  });

  it("accepts every GLYPHS character, space included", () => {
    const schema = text(10);
    for (const ch of GLYPHS) {
      expect(accepts(schema, ch), JSON.stringify(ch)).toBe(true);
    }
    expect(accepts(schema, "Hi there!")).toBe(true);
  });

  it("rejects the empty string with bad_text", () => {
    expect(failCode(text(5), "")).toBe("bad_text");
    expect(failCode(text(5, "titleLengthMax"), "")).toBe("bad_text");
  });

  it("rejects a character outside GLYPHS with bad_text", () => {
    for (const v of ["é", "ab\ncd", "tab\t", "\u0000", "日本"]) {
      expect(failCode(text(20), v), JSON.stringify(v)).toBe("bad_text");
      expect(failCode(text(20, "textLengthMax"), v), JSON.stringify(v)).toBe("bad_text");
    }
  });

  it("rejects a string over max with bad_text when no limitName is given", () => {
    expect(failCode(text(5), "abcdef")).toBe("bad_text");
  });

  it("rejects a string over max with the limit code when limitName is given", () => {
    expect(failCode(text(5, "titleLengthMax"), "abcdef")).toBe(LIMIT_CODES.titleLengthMax);
    expect(failCode(text(5, "titleLengthMax"), "abcdef")).toBe("limit_title_length_max");
    expect(failCode(text(6, "counterLabelMax"), "abcdefg")).toBe("limit_counter_label_max");
  });

  it("accepts a string at max even with a limitName", () => {
    expect(accepts(text(5, "titleLengthMax"), "abcde")).toBe(true);
  });

  it("never changes its input: the parsed output is the same string", () => {
    for (const v of ["a", " padded ", "Hello, World!", "  "]) {
      const r = text(20).safeParse(v);
      expect(r.success).toBe(true);
      expect(r.success && r.data).toBe(v);
    }
  });

  it("rejects non-string input", () => {
    for (const v of NON_STRINGS) {
      expect(text(5).safeParse(v).success).toBe(false);
    }
  });
});

describe("intIn(min, max, limitName?)", () => {
  it("accepts both bounds and values between", () => {
    const schema = intIn(0, 10);
    for (const v of [0, 1, 5, 10]) {
      expect(accepts(schema, v), String(v)).toBe(true);
    }
    const negative = intIn(-2048, 2048);
    for (const v of [-2048, -1, 0, 1, 2048]) {
      expect(accepts(negative, v), String(v)).toBe(true);
    }
  });

  it("returns the input unchanged", () => {
    const r = intIn(0, 10).safeParse(7);
    expect(r.success && r.data).toBe(7);
  });

  it("rejects a fraction, NaN, and infinities with bad_number", () => {
    const schema = intIn(0, 10);
    for (const v of [0.5, 1.25, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(failCode(schema, v), String(v)).toBe("bad_number");
    }
  });

  it("rejects negative zero with bad_number", () => {
    expect(failCode(intIn(0, 10), -0)).toBe("bad_number");
    expect(failCode(intIn(-5, 5), -0)).toBe("bad_number");
  });

  it("rejects a numeric string and a boolean with bad_number", () => {
    const schema = intIn(0, 10);
    for (const v of ["5", "0", "", true, false]) {
      expect(failCode(schema, v), String(v)).toBe("bad_number");
    }
  });

  it("rejects an integer outside either bound with out_of_range", () => {
    const schema = intIn(0, 10);
    expect(failCode(schema, 11)).toBe("out_of_range");
    expect(failCode(schema, -1)).toBe("out_of_range");
    expect(failCode(schema, 1_000_000)).toBe("out_of_range");
    const wide = intIn(-2048, 2048);
    expect(failCode(wide, 2049)).toBe("out_of_range");
    expect(failCode(wide, -2049)).toBe("out_of_range");
  });

  it("rejects an integer outside either bound with the limit code when limitName is given", () => {
    const schema = intIn(1, 8, "levelsMax");
    expect(failCode(schema, 9)).toBe(LIMIT_CODES.levelsMax);
    expect(failCode(schema, 0)).toBe("limit_levels_max");
    expect(accepts(schema, 1)).toBe(true);
    expect(accepts(schema, 8)).toBe(true);
  });

  it("keeps bad_number for non-integers even when limitName is given", () => {
    const schema = intIn(1, 8, "levelsMax");
    expect(failCode(schema, 2.5)).toBe("bad_number");
    expect(failCode(schema, Number.NaN)).toBe("bad_number");
    expect(failCode(schema, "3")).toBe("bad_number");
    expect(failCode(schema, true)).toBe("bad_number");
  });
});
