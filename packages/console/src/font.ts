// The built-in font: 95 printable ASCII glyphs plus a fallback box, packed once at load
// into a separate bank that never counts against the cartridge tile bank (D-40).
// Spec: console-runtime, task 7.1. Requirements 6.1, 6.2, 6.3, 6.4, 6.5. Decisions D-42, D-44.
import { GLYPH_ROWS } from "./font-data";
import { LIMITS } from "./limits";
import { packTile } from "./tile";

const FIRST_CODE = 0x20;
const LAST_CODE = 0x7e;
const INK_SHADE = 3;

// Printable ASCII in code order. Glyph g is the character with code 0x20 + g.
export const GLYPHS = Array.from({ length: LAST_CODE - FIRST_CODE + 1 }, (_, g) =>
  String.fromCharCode(FIRST_CODE + g),
).join("");

// Index 95 sits after the last printable character. Any character outside GLYPHS uses it.
export const FALLBACK_GLYPH = GLYPHS.length;

// Ink is shade 3 on shade 0, so the art reads dark on light, matching the palette order.
function glyphPixels(rows: readonly string[]): number[] {
  const pixels: number[] = [];
  for (const row of rows) {
    for (const ch of row) {
      pixels.push(ch === "#" ? INK_SHADE : 0);
    }
  }
  return pixels;
}

function buildFontBank(): Uint8Array {
  const bank = new Uint8Array(LIMITS.glyphCount * LIMITS.tileBytes);
  for (let g = 0; g < LIMITS.glyphCount; g++) {
    const packed = packTile(glyphPixels(GLYPH_ROWS[g] ?? []));
    bank.set(packed, g * LIMITS.tileBytes);
  }
  return bank;
}

export const FONT_BANK: Uint8Array = buildFontBank();

function glyphForCodePoint(codePoint: number): number {
  return codePoint >= FIRST_CODE && codePoint <= LAST_CODE
    ? codePoint - FIRST_CODE
    : FALLBACK_GLYPH;
}

// Text is never parsed: no markup, no escape codes. Each code point maps to one glyph,
// so newlines and emoji become the fallback box rather than changing the layout.
export function textToGlyphs(text: string): Uint8Array {
  const glyphs: number[] = [];
  for (const ch of text) {
    glyphs.push(glyphForCodePoint(ch.codePointAt(0) ?? -1));
  }
  return Uint8Array.from(glyphs);
}

export function isRenderableText(text: string): boolean {
  for (const ch of text) {
    if (glyphForCodePoint(ch.codePointAt(0) ?? -1) === FALLBACK_GLYPH) {
      return false;
    }
  }
  return true;
}
