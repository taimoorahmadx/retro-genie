// Pins the error code list, EditError, and the Result helpers (D-69).
// Spec: game-schema-and-template-system, task 2.4. Requirements 3.6, 3.7.
import type { Result } from "@retrogenie/console";
import { describe, expect, expectTypeOf, it } from "vitest";
import { type EditError, ERROR_CODES, type ErrorCode, editError, err, ok } from "./errors";
import { LIMIT_CODES } from "./limits";

// Every code of design "Error codes (D-69)" except the limit_* group, which comes from LIMIT_CODES.
const DESIGN_CODES = [
  "wrong_type",
  "unknown_key",
  "missing_key",
  "bad_enum",
  "not_json",
  "too_large",
  "bad_id",
  "bad_template_id",
  "bad_text",
  "bad_number",
  "out_of_range",
  "unknown_reference",
  "wrong_kind_reference",
  "duplicate_id",
  "reserved_id",
  "unsupported_for_engine",
  "incompatible_kind_role",
  "incompatible_control_ability",
  "incompatible_kind_behavior",
  "ability_needs_jump",
  "ability_conflict",
  "shoot_needs_projectile",
  "role_fields_mismatch",
  "selector_not_allowed",
  "start_button_reserved",
  "art_size_mismatch",
  "bad_tile_row",
  "tile_map_size",
  "tile_map_cell",
  "audio_slot_source",
  "position_outside_level",
  "area_outside_level",
  "no_win_path",
  "no_lose_path",
  "newer_schema_version",
  "bad_schema_version",
  "newer_engine_version",
  "bad_engine_version",
  "decompressed_too_large",
  "encoded_too_large",
  "size_function_failed",
  "ops_not_array",
  "op_bad_type",
  "op_bad_path",
  "op_not_settable",
  "op_not_addable",
  "op_bad_value",
  "op_start_not_first",
  "op_start_repeated",
  "op_unknown_entry",
  "op_duplicate_entry",
  "op_unknown_template",
  "op_bad_index",
] as const;

describe("ERROR_CODES", () => {
  it("has no duplicates", () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
  });

  it("contains every code of the design table", () => {
    for (const code of DESIGN_CODES) {
      expect(ERROR_CODES, code).toContain(code);
    }
  });

  it("contains every LIMIT_CODES value", () => {
    for (const code of Object.values(LIMIT_CODES)) {
      expect(ERROR_CODES, code).toContain(code);
    }
  });

  it("is usable as the ErrorCode type", () => {
    const sample: ErrorCode = "bad_id";
    const fromLimit: ErrorCode = "limit_id_length_max";
    expect(ERROR_CODES).toContain(sample);
    expect(ERROR_CODES).toContain(fromLimit);
    // @ts-expect-error a code that is not in the union is rejected at compile time
    const bad: ErrorCode = "not_a_code";
    expect(typeof bad).toBe("string");
  });
});

describe("editError", () => {
  it("returns a frozen EditError with code and path", () => {
    const e = editError("bad_id", ["entities", 2, "id"]);
    expect(e.code).toBe("bad_id");
    expect(e.path).toEqual(["entities", 2, "id"]);
    expect(Object.isFrozen(e)).toBe(true);
  });

  it("omits the op key when op is not given", () => {
    const e = editError("bad_id", ["id"]);
    expect("op" in e).toBe(false);
    expect(Object.keys(e).sort()).toEqual(["code", "path"]);
  });

  it("carries the op index when given, including 0", () => {
    expect(editError("op_bad_path", ["rules"], 3).op).toBe(3);
    const zero = editError("op_bad_path", ["rules"], 0);
    expect("op" in zero).toBe(true);
    expect(zero.op).toBe(0);
  });

  it("returns an EditError", () => {
    expectTypeOf(editError("bad_id", [])).toExtend<EditError>();
  });
});

describe("ok and err", () => {
  it("ok(value) is { ok: true, value }", () => {
    expect(ok(42)).toEqual({ ok: true, value: 42 });
    const payload = { a: 1 };
    const r = ok(payload);
    expect(r.ok).toBe(true);
    expect((r as { value: unknown }).value).toBe(payload);
  });

  it("err(errors) is { ok: false, error: errors } with the field named error", () => {
    const errors = [editError("bad_id", ["id"]), editError("bad_text", ["title"], 1)];
    const r = err(errors);
    expect(r).toEqual({ ok: false, error: errors });
    expect((r as { error: unknown }).error).toBe(errors);
    expect("errors" in r).toBe(false);
  });

  it("match the console Result<T, readonly EditError[]> shape", () => {
    const good: Result<number, readonly EditError[]> = ok(1);
    const bad: Result<number, readonly EditError[]> = err([editError("bad_number", [])]);
    expect(good.ok).toBe(true);
    expect(bad.ok).toBe(false);
  });
});
