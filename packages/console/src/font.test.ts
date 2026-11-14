// Structure checks for the built-in font (design.md "Font and text"). The glyph
// art is reviewed by a human through font-preview, so it is not pinned here.
// Spec: console-runtime, task 7.1. Requirements 6.1, 6.2, 6.5.
import { describe, expect, it } from "vitest";
import { FALLBACK_GLYPH, FONT_BANK, GLYPHS } from "./font";
import { GLYPH_ROWS } from "./font-data";
import { LIMITS } from "./limits";

describe("font-data GLYPH_ROWS (R6.1)", () => {
  it("has 96 glyphs", () => {
    expect(GLYPH_ROWS.length).toBe(96);
    expect(GLYPH_ROWS.length).toBe(LIMITS.glyphCount);
  });

  it("gives every glyph 8 rows", () => {
    for (const [g, rows] of GLYPH_ROWS.entries()) {
      expect(rows.length, `glyph ${g} row count`).toBe(8);
    }
  });

  it("gives every row 8 characters", () => {
    for (const [g, rows] of GLYPH_ROWS.entries()) {
      for (const [r, row] of rows.entries()) {
        expect(row.length, `glyph ${g} row ${r} length`).toBe(8);
      }
    }
  });

  it('uses only "." and "#" in every row', () => {
    for (const [g, rows] of GLYPH_ROWS.entries()) {
      for (const [r, row] of rows.entries()) {
        expect(row, `glyph ${g} row ${r}`).toMatch(/^[.#]{8}$/);
      }
    }
  });
});

describe("GLYPHS and FALLBACK_GLYPH (R6.2)", () => {
  it("lists the 95 printable ASCII characters", () => {
    expect(GLYPHS.length).toBe(95);
  });

  it("runs from U+0020 to U+007E in code order", () => {
    expect(GLYPHS.charCodeAt(0)).toBe(0x20);
    expect(GLYPHS.charCodeAt(94)).toBe(0x7e);
    for (let g = 0; g < GLYPHS.length; g++) {
      expect(GLYPHS.charCodeAt(g), `glyph ${g}`).toBe(0x20 + g);
    }
  });

  it("puts the fallback glyph at index 95, after the last character", () => {
    expect(FALLBACK_GLYPH).toBe(95);
    expect(FALLBACK_GLYPH).toBe(GLYPHS.length);
    expect(FALLBACK_GLYPH).toBeLessThan(LIMITS.glyphCount);
  });
});

describe("FONT_BANK (R6.5)", () => {
  it("is a Uint8Array of 1,536 bytes", () => {
    expect(FONT_BANK).toBeInstanceOf(Uint8Array);
    expect(FONT_BANK.length).toBe(1536);
  });

  it("is 96 glyphs of 16 bytes each", () => {
    expect(FONT_BANK.length).toBe(LIMITS.glyphCount * LIMITS.tileBytes);
  });
});
