// Keeps LIMITS and .kiro/steering/console-spec.md in step: the spec is also the genie's
// prompt, so a limit changed in only one place would mislead players or the genie.
// Numbers are captured with regexes and compared; prose is not compared.
// Spec: console-runtime, task 12.2. Requirements 1.1, 1.3, 6.1.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GLYPHS } from "./font";
import { LIMITS } from "./limits";

const SPEC_URL = new URL("../../../.kiro/steering/console-spec.md", import.meta.url);
const spec = readFileSync(SPEC_URL, "utf8");

function capture(pattern: RegExp): number[] {
  const match = pattern.exec(spec);
  expect(match, `console-spec.md has no line matching ${pattern}`).not.toBeNull();
  return (match ?? []).slice(1).map(Number);
}

describe("console-spec.md numbers match LIMITS (R1.1, R1.3)", () => {
  it("screen size in pixels and tiles", () => {
    const [width, height, tilesX, tilesY] = capture(
      /^- Screen: (\d+) × (\d+) pixels, which is (\d+) × (\d+) tiles/m,
    );
    expect(width).toBe(LIMITS.screenWidth);
    expect(height).toBe(LIMITS.screenHeight);
    expect(tilesX).toBe(LIMITS.screenTilesX);
    expect(tilesY).toBe(LIMITS.screenTilesY);
  });

  it("tile size", () => {
    const [size] = capture(/^- Tile: (\d+) × \d+ pixels/m);
    expect(size).toBe(LIMITS.tileSize);
  });

  it("shade count", () => {
    const [shades] = capture(/^- Exactly (\d+) shades/m);
    expect(shades).toBe(LIMITS.shadeCount);
  });

  it("sprites per screen and per line", () => {
    const [perScreen, perLine] = capture(
      /^- Up to (\d+) sprites on screen and up to (\d+) on one horizontal line/m,
    );
    expect(perScreen).toBe(LIMITS.spritesPerScreen);
    expect(perLine).toBe(LIMITS.spritesPerLine);
  });

  it("tile bank size", () => {
    const [bank] = capture(/^- Tile bank: up to (\d+) unique tiles/m);
    expect(bank).toBe(LIMITS.tileBankMax);
  });
});

describe("console-spec.md glyph-set line matches the font (R6.1)", () => {
  const glyphLine = spec.split("\n").find((line) => line.startsWith("- Text uses the built-in"));

  it("the glyph-set line exists", () => {
    expect(glyphLine).toBeDefined();
  });

  it("names the 8 × 8 font at the tile size", () => {
    const match = /built-in (\d+) × (\d+) font/.exec(glyphLine ?? "");
    expect(match, "glyph-set line has no 'built-in N × N font'").not.toBeNull();
    expect(Number(match?.[1])).toBe(LIMITS.tileSize);
    expect(Number(match?.[2])).toBe(LIMITS.tileSize);
  });

  it("a full-width line is one screen row of tiles", () => {
    const match = /fits (\d+) characters/.exec(glyphLine ?? "");
    expect(match, "glyph-set line has no 'fits N characters'").not.toBeNull();
    expect(Number(match?.[1])).toBe(LIMITS.screenTilesX);
  });

  it("says the set is printable ASCII, which is GLYPHS, plus one fallback box", () => {
    expect(glyphLine).toContain("(printable ASCII)");
    expect(GLYPHS.length).toBe(95);
    expect(LIMITS.glyphCount).toBe(GLYPHS.length + 1);
  });
});

describe("console-spec.md records decisions D-39 to D-42", () => {
  it.each([
    "Layers, drawn back to front (D-39)",
    "The built-in font is separate and does not count (D-40)",
    "Select = Shift (D-41)",
    "Any other character shows as a box (D-42)",
  ])("contains %j", (text) => {
    expect(spec).toContain(text);
  });

  it("the tile bank line carries (D-40)", () => {
    const bankLine = spec.split("\n").find((line) => line.startsWith("- Tile bank:"));
    expect(bankLine).toContain("(D-40)");
  });
});
