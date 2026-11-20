// Pins the cartridge envelope constants from design C1.
// Spec: cartridge-format, task 1.1. Requirements 2.1, 3.1.
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import {
  DEFLATE_LEVEL,
  FORMAT_VERSION,
  HEADER_BYTES,
  INFLATE_SLICE_BYTES,
  MAGIC,
  SHARE_TEXT_MAX_CHARS,
  SIZE_UNKNOWN,
} from "./types";

describe("cartridge constants", () => {
  it("FORMAT_VERSION is 1", () => {
    expect(FORMAT_VERSION).toBe(1);
  });

  it("MAGIC is the bytes of RGC", () => {
    expect(Array.from(MAGIC)).toEqual([0x52, 0x47, 0x43]);
  });

  it("HEADER_BYTES is 5", () => {
    expect(HEADER_BYTES).toBe(5);
  });

  it("INFLATE_SLICE_BYTES is 64", () => {
    expect(INFLATE_SLICE_BYTES).toBe(64);
  });

  it("DEFLATE_LEVEL is 6", () => {
    expect(DEFLATE_LEVEL).toBe(6);
  });

  it("SIZE_UNKNOWN is Number.MAX_SAFE_INTEGER", () => {
    expect(SIZE_UNKNOWN).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("SHARE_TEXT_MAX_CHARS is the base64url length of the compressed cap", () => {
    expect(SHARE_TEXT_MAX_CHARS).toBe(Math.ceil((SCHEMA_LIMITS.cartridgeCompressedMax * 4) / 3));
  });
});
