// Unit tests for the framebuffer and its RGBA conversion. The property test for the
// palette mapping (CR-P3) is task 6.4; these pin the hand-checkable cases.
// Spec: console-runtime, task 6.3. Requirements 2.5, 2.6, 2.7.
import { describe, expect, it } from "vitest";
import { createFramebuffer, toRgba } from "./framebuffer";
import { LIMITS } from "./limits";
import { PALETTES } from "./palette";

const PIXELS = LIMITS.framebufferSize;
const GREEN = PALETTES[0].colors;
// A palette with distinct channel values, so a swapped channel shows up.
const TEST_PALETTE = [0x010203, 0x0a0b0c, 0x112233, 0xf0e0d0] as const;

function rgbaAt(rgba: Uint8ClampedArray, index: number): number[] {
  return Array.from(rgba.slice(index * 4, index * 4 + 4));
}

describe("createFramebuffer", () => {
  it("returns a Uint8Array of 23,040 entries", () => {
    const fb = createFramebuffer();
    expect(fb).toBeInstanceOf(Uint8Array);
    expect(fb.length).toBe(PIXELS);
    expect(fb.length).toBe(LIMITS.screenWidth * LIMITS.screenHeight);
  });

  it("starts filled with shade 0", () => {
    expect(createFramebuffer().every((v) => v === 0)).toBe(true);
  });

  it("returns a new buffer on every call", () => {
    const a = createFramebuffer();
    const b = createFramebuffer();
    expect(a).not.toBe(b);
    a[0] = 3;
    expect(b[0]).toBe(0);
  });
});

describe("toRgba", () => {
  it("returns a Uint8ClampedArray with 4 bytes per pixel", () => {
    const rgba = toRgba(createFramebuffer(), TEST_PALETTE);
    expect(rgba).toBeInstanceOf(Uint8ClampedArray);
    expect(rgba.length).toBe(PIXELS * 4);
  });

  it("writes red, green, blue, then alpha 255 for each shade", () => {
    const fb = createFramebuffer();
    fb[0] = 0;
    fb[1] = 1;
    fb[2] = 2;
    fb[3] = 3;
    const rgba = toRgba(fb, TEST_PALETTE);
    expect(rgbaAt(rgba, 0)).toEqual([0x01, 0x02, 0x03, 255]);
    expect(rgbaAt(rgba, 1)).toEqual([0x0a, 0x0b, 0x0c, 255]);
    expect(rgbaAt(rgba, 2)).toEqual([0x11, 0x22, 0x33, 255]);
    expect(rgbaAt(rgba, 3)).toEqual([0xf0, 0xe0, 0xd0, 255]);
  });

  it("maps the pixel at (x, y) from index y * 160 + x", () => {
    const fb = createFramebuffer();
    const x = 7;
    const y = 5;
    fb[y * LIMITS.screenWidth + x] = 3;
    const rgba = toRgba(fb, TEST_PALETTE);
    expect(rgbaAt(rgba, y * LIMITS.screenWidth + x)).toEqual([0xf0, 0xe0, 0xd0, 255]);
    expect(rgbaAt(rgba, y * LIMITS.screenWidth + x + 1)).toEqual([0x01, 0x02, 0x03, 255]);
    expect(rgbaAt(rgba, (y + 1) * LIMITS.screenWidth + x)).toEqual([0x01, 0x02, 0x03, 255]);
  });

  it("converts the first and last pixels of the screen", () => {
    const fb = createFramebuffer();
    fb[0] = 2;
    fb[PIXELS - 1] = 1;
    const rgba = toRgba(fb, TEST_PALETTE);
    expect(rgbaAt(rgba, 0)).toEqual([0x11, 0x22, 0x33, 255]);
    expect(rgbaAt(rgba, PIXELS - 1)).toEqual([0x0a, 0x0b, 0x0c, 255]);
  });

  it("gives every pixel of an all-shade-0 buffer the palette's shade 0 color and alpha 255", () => {
    const rgba = toRgba(createFramebuffer(), GREEN);
    const expected = [(GREEN[0] >> 16) & 0xff, (GREEN[0] >> 8) & 0xff, GREEN[0] & 0xff, 255];
    for (let i = 0; i < PIXELS; i++) {
      expect(rgbaAt(rgba, i)).toEqual(expected);
    }
  });

  it("changes only the colors when the palette changes", () => {
    const fb = createFramebuffer();
    for (let i = 0; i < PIXELS; i++) fb[i] = i & 3;
    const before = fb.slice();
    toRgba(fb, PALETTES[0].colors);
    toRgba(fb, PALETTES[1].colors);
    expect(Array.from(fb)).toEqual(Array.from(before));
  });

  it("does not modify the framebuffer", () => {
    const fb = createFramebuffer();
    for (let i = 0; i < PIXELS; i++) fb[i] = (i * 7) & 3;
    const before = fb.slice();
    toRgba(fb, TEST_PALETTE);
    expect(Array.from(fb)).toEqual(Array.from(before));
  });

  it("uses value & 3 for entries above 3, so it stays total", () => {
    const fb = createFramebuffer();
    fb[0] = 4; // 0b100 -> 0
    fb[1] = 5; // 0b101 -> 1
    fb[2] = 6; // 0b110 -> 2
    fb[3] = 7; // 0b111 -> 3
    fb[4] = 255; // 0b11111111 -> 3
    const rgba = toRgba(fb, TEST_PALETTE);
    expect(rgbaAt(rgba, 0)).toEqual([0x01, 0x02, 0x03, 255]);
    expect(rgbaAt(rgba, 1)).toEqual([0x0a, 0x0b, 0x0c, 255]);
    expect(rgbaAt(rgba, 2)).toEqual([0x11, 0x22, 0x33, 255]);
    expect(rgbaAt(rgba, 3)).toEqual([0xf0, 0xe0, 0xd0, 255]);
    expect(rgbaAt(rgba, 4)).toEqual([0xf0, 0xe0, 0xd0, 255]);
  });

  it("writes into the out buffer and returns it when one is given", () => {
    const out = new Uint8ClampedArray(PIXELS * 4);
    const fb = createFramebuffer();
    fb[0] = 3;
    const result = toRgba(fb, TEST_PALETTE, out);
    expect(result).toBe(out);
    expect(rgbaAt(out, 0)).toEqual([0xf0, 0xe0, 0xd0, 255]);
  });

  it("overwrites every byte of a dirty out buffer", () => {
    const out = new Uint8ClampedArray(PIXELS * 4).fill(77);
    toRgba(createFramebuffer(), TEST_PALETTE, out);
    const fresh = toRgba(createFramebuffer(), TEST_PALETTE);
    expect(Array.from(out)).toEqual(Array.from(fresh));
  });

  it("returns a new buffer on every call when no out buffer is given", () => {
    const fb = createFramebuffer();
    const a = toRgba(fb, TEST_PALETTE);
    const b = toRgba(fb, TEST_PALETTE);
    expect(a).not.toBe(b);
    expect(Array.from(a)).toEqual(Array.from(b));
  });

  it("works with every built-in palette", () => {
    for (const p of PALETTES) {
      const fb = createFramebuffer();
      fb[0] = 0;
      fb[1] = 1;
      fb[2] = 2;
      fb[3] = 3;
      const rgba = toRgba(fb, p.colors);
      for (let shade = 0; shade < LIMITS.shadeCount; shade++) {
        const c = Array.from(p.colors)[shade];
        if (c === undefined) throw new Error(`palette ${p.id} has no color for shade ${shade}`);
        expect(rgbaAt(rgba, shade)).toEqual([(c >> 16) & 0xff, (c >> 8) & 0xff, c & 0xff, 255]);
      }
    }
  });
});
