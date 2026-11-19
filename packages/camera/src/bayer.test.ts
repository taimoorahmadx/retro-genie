// Bayer half of the spec-vs-vibe experiment (vibe-coded, no spec).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { bayerDither, bayerPhotoToSprite } from "./bayer";
import * as api from "./index";
import { photoToSprite } from "./photo-to-sprite";
import {
  arbHostileOptions,
  arbHostilePixels,
  arbPixelInput,
  checkNeverThrows,
  checkPhotoContract,
  type PhotoFn,
} from "./testing";
import type { PhotoOptions, PixelBuffer } from "./types";

const fn: PhotoFn = (pixels, options) =>
  bayerPhotoToSprite(pixels as PixelBuffer, options as PhotoOptions | undefined);

const flat = (value: number, size: number): Uint8Array => new Uint8Array(size * size).fill(value);

// A horizontal ramp, dark on the left and bright on the right, as an RGBA photo.
function ramp(width: number, height: number): PixelBuffer {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = Math.floor((x * 255) / (width - 1));
      data.set([v, v, v, 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

describe("bayerDither", () => {
  it("maps pure black to shade 3 and pure white to shade 0", () => {
    expect(new Set(bayerDither(flat(0, 8), 8))).toEqual(new Set([3]));
    expect(new Set(bayerDither(flat(255, 8), 8))).toEqual(new Set([0]));
  });

  it("keeps the exact shade levels 85 and 170 solid", () => {
    expect(new Set(bayerDither(flat(85, 8), 8))).toEqual(new Set([2]));
    expect(new Set(bayerDither(flat(170, 8), 8))).toEqual(new Set([1]));
  });

  it("repeats a 4 x 4 pattern across the grid", () => {
    const out = bayerDither(flat(40, 16), 16);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        expect(out[y * 16 + x]).toBe(out[(y % 4) * 16 + (x % 4)]);
      }
    }
  });

  it("mixes only the two neighbouring shades for a flat mid value", () => {
    const out = bayerDither(flat(128, 16), 16);
    expect(new Set(out)).toEqual(new Set([1, 2]));
  });

  it("gives about half of each neighbouring shade at the midpoint of a band", () => {
    const out = bayerDither(flat(42, 16), 16); // 42 / 85 is close to 0.5
    const light = Array.from(out).filter((s) => s === 3).length;
    expect(light).toBeGreaterThanOrEqual(112);
    expect(light).toBeLessThanOrEqual(144);
  });

  it("never gets darker as the input gets lighter (per cell)", () => {
    for (let v = 0; v < 255; v++) {
      const a = bayerDither(flat(v, 4), 4);
      const b = bayerDither(flat(v + 1, 4), 4);
      for (let i = 0; i < 16; i++) expect(b[i] as number).toBeLessThanOrEqual(a[i] as number);
    }
  });

  it("only produces shades 0 to 3 for every input byte", () => {
    for (let v = 0; v < 256; v++) {
      for (const s of bayerDither(flat(v, 4), 4)) expect([0, 1, 2, 3]).toContain(s);
    }
  });
});

describe("bayerPhotoToSprite", () => {
  it("is exported from the package index", () => {
    expect(api.bayerPhotoToSprite).toBe(bayerPhotoToSprite);
  });

  it("returns the requested sizes", () => {
    const photo = ramp(40, 30);
    for (const size of [8, 16] as const) {
      const r = bayerPhotoToSprite(photo, { size });
      expect(r.ok && r.value.size).toBe(size);
      expect(r.ok && r.value.tiles.length).toBe(size === 8 ? 1 : 4);
    }
  });

  it("dark to light across a ramp: left side darker than right side", () => {
    const r = bayerPhotoToSprite(ramp(64, 64), { size: 8 });
    if (!r.ok) throw new Error("expected ok");
    const tile = r.value.tiles[0] as readonly number[];
    const col = (x: number): number => {
      let sum = 0;
      for (let y = 0; y < 8; y++) sum += tile[y * 8 + x] as number;
      return sum;
    };
    expect(col(0)).toBeGreaterThan(col(7));
  });

  it("rejects bad input with the same error codes as photoToSprite", () => {
    const px = ramp(8, 8);
    const cases: [unknown, unknown][] = [
      [null, undefined],
      [{ width: 0, height: 1, data: new Uint8Array(0) }, undefined],
      [{ width: 2, height: 2, data: new Uint8Array(3) }, undefined],
      [px, { size: 12 }],
      [px, { crop: { x: 0, y: 0, side: 99 } }],
      [px, { visibleShadesOnly: "yes" }],
    ];
    for (const [p, o] of cases) {
      const a = bayerPhotoToSprite(p as PixelBuffer, o as PhotoOptions);
      const b = photoToSprite(p as PixelBuffer, o as PhotoOptions);
      expect(a.ok).toBe(false);
      expect(a).toEqual(b);
    }
  });

  it("honours visibleShadesOnly", () => {
    const black = { width: 4, height: 4, data: new Uint8Array(64).fill(0) };
    for (let i = 3; i < 64; i += 4) black.data[i] = 255;
    const white = { ...black, data: new Uint8Array(64).fill(255) };
    const r = bayerPhotoToSprite(white, { size: 8, visibleShadesOnly: true });
    expect(r.ok && r.value.tiles[0]?.every((s) => s >= 1)).toBe(true);
  });

  it("differs from Atkinson on a photo (so the two really are different algorithms)", () => {
    const photo = ramp(64, 64);
    expect(bayerPhotoToSprite(photo)).not.toEqual(photoToSprite(photo));
  });
});

describe("Bayer shared photo contract (CS-P1 helpers)", () => {
  it("checkPhotoContract holds for well-formed input", () => {
    fc.assert(
      fc.property(arbPixelInput, ({ pixels, options }) => {
        checkPhotoContract(fn, pixels, options);
      }),
      { numRuns: 200 },
    );
  });

  it("checkNeverThrows holds for hostile input", () => {
    fc.assert(
      fc.property(arbHostilePixels, arbHostileOptions, (pixels, options) => {
        checkNeverThrows(fn, pixels, options);
      }),
      { numRuns: 200 },
    );
  });
});
