import { createFramebuffer } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import { framebufferToAscii } from "./ascii";

const WIDTH = 160;
const HEIGHT = 144;
const GLYPHS = [".", "-", "+", "#"] as const;

// Only shades 0 to 3 here: the spec does not say what a larger value renders as.
function patternFramebuffer(): Uint8Array {
  const fb = createFramebuffer();
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      fb[y * WIDTH + x] = (x * 3 + y * 5 + (x >> 2)) % 4;
    }
  }
  return fb;
}

describe("framebufferToAscii", () => {
  it('"full" gives 144 rows of 160 characters, each ending in a newline, shades 0 to 3 as . - + #', () => {
    const fb = patternFramebuffer();
    const text = framebufferToAscii(fb, "full");
    expect(text.length).toBe(HEIGHT * (WIDTH + 1));
    const rows = text.split("\n");
    expect(rows.length).toBe(HEIGHT + 1);
    expect(rows[HEIGHT]).toBe("");
    for (let y = 0; y < HEIGHT; y++) {
      const expected = Array.from({ length: WIDTH }, (_, x) => GLYPHS[fb[y * WIDTH + x] ?? 0]).join(
        "",
      );
      expect(rows[y]).toBe(expected);
    }
  });

  it('"half" (the default) gives 72 rows of 80 characters, each block showing its darkest shade', () => {
    const fb = patternFramebuffer();
    const text = framebufferToAscii(fb);
    expect(text).toBe(framebufferToAscii(fb, "half"));
    expect(text.length).toBe(72 * 81);
    const rows = text.split("\n");
    expect(rows.length).toBe(73);
    expect(rows[72]).toBe("");
    for (let r = 0; r < 72; r++) {
      const expected = Array.from({ length: 80 }, (_, c) => {
        const shades = [0, 1].flatMap((dy) =>
          [0, 1].map((dx) => fb[(2 * r + dy) * WIDTH + 2 * c + dx] ?? 0),
        );
        return GLYPHS[Math.max(...shades)];
      }).join("");
      expect(rows[r]).toBe(expected);
    }
  });

  it('"half" picks the one dark pixel of a block wherever it sits, and an empty screen is all dots', () => {
    const blank = framebufferToAscii(createFramebuffer(), "half");
    expect(blank).toBe(`${".".repeat(80)}\n`.repeat(72));
    for (const [dx, dy] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ] as const) {
      const fb = createFramebuffer();
      fb[(10 + dy) * WIDTH + 20 + dx] = 3;
      const rows = framebufferToAscii(fb, "half").split("\n");
      expect(rows[5]?.[10]).toBe("#");
      expect(rows.join("").split("#").length - 1).toBe(1);
    }
  });
});
