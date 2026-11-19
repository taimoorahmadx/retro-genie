// Smoke test for the package entry, the error codes, and the ok/err helpers.
// Spec: camera-to-sprite, task 1.1. Requirements 1.6, 4.2.
import { describe, expect, it } from "vitest";
import * as camera from "./index";
import { err, ok } from "./types";

describe("@retrogenie/camera entry", () => {
  it("imports and exports CAMERA_ERROR_CODES", () => {
    expect(camera.CAMERA_ERROR_CODES).toBeDefined();
  });

  it("CAMERA_ERROR_CODES holds exactly the ten codes, in design order", () => {
    expect([...camera.CAMERA_ERROR_CODES]).toEqual([
      "bad_dimensions",
      "too_many_pixels",
      "bad_data",
      "bad_data_length",
      "bad_options",
      "bad_crop",
      "unknown_slot",
      "size_mismatch",
      "bad_tiles",
      "tile_bank_full",
    ]);
    expect(new Set(camera.CAMERA_ERROR_CODES).size).toBe(10);
  });
});

describe("ok and err helpers", () => {
  it("ok(1) equals { ok: true, value: 1 }", () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
  });

  it('err("bad_crop") equals { ok: false, error: { code: "bad_crop" } }', () => {
    expect(err("bad_crop")).toEqual({ ok: false, error: { code: "bad_crop" } });
  });
});
