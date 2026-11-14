// Prints every built-in glyph as text, so a human can review the font art.
// Spec: console-runtime, task 7.1. Requirements 6.1, 6.2.
// Run from packages/console with `node --experimental-strip-types scripts/font-preview.ts`.
// It imports only font-data.ts, the source of the art, because strip-types needs explicit
// extensions and font.ts imports modules without them. Importing it has no side effects.
import { GLYPH_ROWS } from "../src/font-data.ts";

const FIRST_CODE = 0x20;
const FALLBACK_INDEX = GLYPH_ROWS.length - 1;

export function formatGlyphPreview(rows: readonly (readonly string[])[]): string {
  const lines: string[] = [];
  for (const [g, glyph] of rows.entries()) {
    const label = g === FALLBACK_INDEX ? "(fallback)" : String.fromCharCode(FIRST_CODE + g);
    lines.push(`glyph ${g} ${label}`);
    for (const row of glyph) {
      lines.push(`  ${row}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}

process.stdout.write(`${formatGlyphPreview(GLYPH_ROWS)}\n`);
