// CR-P3: palette mapping.
// design.md, Correctness Properties, "Property 3" (ID CR-P3): for any framebuffer
// and palette, each toRgba pixel is the palette color of its shade, with alpha 255.
// The design adds that entries above 3 map through `value & 3`, so toRgba is total.
// R2.7 (the renderer takes no palette) means the framebuffer must not depend on, or
// be changed by, the palette conversion.
// Spec: console-runtime, task 6.4. Requirements 2.5, 2.7.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { toRgba } from "./framebuffer";
import { LIMITS } from "./limits";
import { arbFramebuffer, arbPalette } from "./testing";

// Each run walks 23,040 pixels, so fewer runs keep the suite fast.
const NUM_RUNS = 200;

// Returns the index of the first wrong pixel, or -1, so a failure names the pixel
// instead of dumping 92,160 bytes.
function firstMismatch(
  fb: Uint8Array,
  palette: readonly [number, number, number, number],
  rgba: Uint8ClampedArray,
): number {
  for (let i = 0; i < fb.length; i++) {
    const color = palette[(fb[i] as number) & 3] as number;
    const o = i * 4;
    if (
      rgba[o] !== (color >> 16) % 256 ||
      rgba[o + 1] !== (color >> 8) % 256 ||
      rgba[o + 2] !== color % 256 ||
      rgba[o + 3] !== 255
    ) {
      return i;
    }
  }
  return -1;
}

// A valid framebuffer with some entries overwritten by values above 3.
const arbFramebufferWithJunk: fc.Arbitrary<Uint8Array> = fc
  .tuple(
    arbFramebuffer,
    fc.array(
      fc.tuple(
        fc.integer({ min: 0, max: LIMITS.framebufferSize - 1 }),
        fc.integer({ min: 4, max: 255 }),
      ),
      { minLength: 1, maxLength: 64 },
    ),
  )
  .map(([fb, junk]) => {
    const copy = new Uint8Array(fb);
    for (const [index, value] of junk) {
      copy[index] = value;
    }
    return copy;
  });

describe("CR-P3: palette mapping", () => {
  it("CR-P3: every toRgba pixel is the palette color of its shade with alpha 255", () => {
    fc.assert(
      fc.property(arbFramebuffer, arbPalette, (fb, palette) => {
        const rgba = toRgba(fb, palette);
        expect(rgba.length).toBe(fb.length * 4);
        expect(firstMismatch(fb, palette, rgba)).toBe(-1);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P3: entries above 3 map to the palette color of value & 3", () => {
    fc.assert(
      fc.property(arbFramebufferWithJunk, arbPalette, (fb, palette) => {
        const rgba = toRgba(fb, palette);
        expect(rgba.length).toBe(fb.length * 4);
        expect(firstMismatch(fb, palette, rgba)).toBe(-1);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P3: writing into a reused out buffer gives the same bytes as a fresh one", () => {
    fc.assert(
      fc.property(
        arbFramebuffer,
        arbPalette,
        fc.integer({ min: 0, max: 255 }),
        (fb, palette, fill) => {
          const out = new Uint8ClampedArray(fb.length * 4).fill(fill);
          const result = toRgba(fb, palette, out);
          expect(result).toBe(out);
          expect(firstMismatch(fb, palette, out)).toBe(-1);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P3: the framebuffer is unchanged by conversion, whatever the palette", () => {
    fc.assert(
      fc.property(arbFramebuffer, arbPalette, arbPalette, (fb, paletteA, paletteB) => {
        const before = new Uint8Array(fb);
        toRgba(fb, paletteA);
        toRgba(fb, paletteB);
        expect(fb).toEqual(before);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
