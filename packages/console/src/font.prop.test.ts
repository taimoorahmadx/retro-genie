// CR-P12: text to glyphs. design.md "Font (R6)" and Property 12.
// The oracle maps each code point through GLYPHS.indexOf, independent of the
// range arithmetic in font.ts.
// Spec: console-runtime, task 7.2. Requirements 6.3, 6.4.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { FALLBACK_GLYPH, GLYPHS, isRenderableText, textToGlyphs } from "./font";
import { LIMITS } from "./limits";
import { arbGlyphText } from "./testing/arbitraries";

const NUM_RUNS = 1_000;

// Binary strings rarely hit printable ASCII, so mix glyph characters with
// arbitrary code points to exercise both branches in one string.
const arbMixedText: fc.Arbitrary<string> = fc.string({
  unit: fc.oneof(
    fc.constantFrom(...GLYPHS),
    fc.string({ unit: "binary", minLength: 1, maxLength: 1 }),
  ),
  maxLength: 40,
});

function expectedGlyphs(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const g = GLYPHS.indexOf(ch);
    out.push(g === -1 ? FALLBACK_GLYPH : g);
  }
  return out;
}

function checkTextToGlyphs(text: string): void {
  const codePoints = Array.from(text);
  const glyphs = textToGlyphs(text);
  const expected = expectedGlyphs(text);

  expect(glyphs).toBeInstanceOf(Uint8Array);
  expect(glyphs.length).toBe(codePoints.length);
  for (const g of glyphs) {
    expect(g).toBeLessThan(LIMITS.glyphCount);
  }
  expect(Array.from(glyphs)).toEqual(expected);

  const hasFallback = expected.includes(FALLBACK_GLYPH);
  expect(isRenderableText(text)).toBe(!hasFallback);
}

describe("CR-P12: text to glyphs", () => {
  it("CR-P12: the fallback glyph is a valid index outside GLYPHS", () => {
    expect(FALLBACK_GLYPH).toBe(GLYPHS.length);
    expect(FALLBACK_GLYPH).toBeLessThan(LIMITS.glyphCount);
  });

  it("CR-P12: one valid glyph per code point, fallback exactly outside GLYPHS (binary strings)", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), (text) => {
        checkTextToGlyphs(text);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P12: one valid glyph per code point, fallback exactly outside GLYPHS (arbGlyphText)", () => {
    fc.assert(
      fc.property(arbGlyphText, (text) => {
        checkTextToGlyphs(text);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P12: one valid glyph per code point, fallback exactly outside GLYPHS (mixed text)", () => {
    fc.assert(
      fc.property(arbMixedText, (text) => {
        checkTextToGlyphs(text);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P12: isRenderableText is true for glyph-set strings and false once an outside character is added", () => {
    fc.assert(
      fc.property(
        arbGlyphText,
        fc.string({ unit: fc.constantFrom(...GLYPHS) }),
        fc.string({ unit: "binary", minLength: 1 }).filter((s) => !isGlyphSetOnly(s)),
        (glyphText, ascii, outside) => {
          expect(isRenderableText(ascii)).toBe(true);
          expect(isRenderableText(`${ascii}${outside}`)).toBe(false);
          expect(isRenderableText(`${outside}${ascii}`)).toBe(false);
          expect(isRenderableText(`${glyphText}${outside}`)).toBe(false);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

function isGlyphSetOnly(text: string): boolean {
  for (const ch of text) {
    if (GLYPHS.indexOf(ch) === -1) return false;
  }
  return true;
}
