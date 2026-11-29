import { PALETTES, toRgba } from "@retrogenie/console";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { encodePng } from "./png";
import { decodePng } from "./png-decode";
import { scaleRgba } from "./scale";

const WIDTH = 160;
const HEIGHT = 144;

// Arbitrary bytes, not only 0 to 3, so the mask in toRgba is covered.
const arbFramebuffer = fc.uint8Array({
  minLength: WIDTH * HEIGHT,
  maxLength: WIDTH * HEIGHT,
});
const arbPalette = fc.constantFrom(...PALETTES);
const arbScale = fc.integer({ min: 1, max: 8 });

describe("PNG encoder", () => {
  it("DK-P3: decoding the PNG of a framebuffer gives back toRgba of that framebuffer", () => {
    fc.assert(
      fc.property(arbFramebuffer, arbPalette, (fb, palette) => {
        const rgba = toRgba(fb, palette.colors);
        const decoded = decodePng(encodePng(WIDTH, HEIGHT, rgba));
        expect(decoded.width).toBe(WIDTH);
        expect(decoded.height).toBe(HEIGHT);
        expect(Array.from(decoded.rgba)).toEqual(Array.from(rgba));
      }),
      { numRuns: 25 },
    );
  });

  it("DK-P3: at scale k the decoded PNG is the exact k by k pixel repeat of toRgba", () => {
    fc.assert(
      fc.property(arbFramebuffer, arbPalette, arbScale, (fb, palette, k) => {
        const rgba = toRgba(fb, palette.colors);
        const decoded = decodePng(
          encodePng(WIDTH * k, HEIGHT * k, scaleRgba(rgba, WIDTH, HEIGHT, k)),
        );
        expect(decoded.width).toBe(WIDTH * k);
        expect(decoded.height).toBe(HEIGHT * k);
        const expected = new Uint8ClampedArray(WIDTH * k * HEIGHT * k * 4);
        for (let y = 0; y < HEIGHT * k; y++) {
          for (let x = 0; x < WIDTH * k; x++) {
            const from = (Math.floor(y / k) * WIDTH + Math.floor(x / k)) * 4;
            const to = (y * WIDTH * k + x) * 4;
            for (let c = 0; c < 4; c++) {
              expected[to + c] = rgba[from + c] ?? 0;
            }
          }
        }
        expect(Array.from(decoded.rgba)).toEqual(Array.from(expected));
      }),
      { numRuns: 8 },
    );
  });
});
