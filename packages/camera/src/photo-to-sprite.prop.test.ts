// CS-P1: a photo can never break the pipeline.
// Feature: camera-to-sprite, Property CS-P1
// Validates: Requirements 1.1, 1.2, 1.4, 1.5, 1.7, 1.8, 1.14, 2.10, 3.6, 3.7
// Spec: camera-to-sprite, task 1.3.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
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

const NUM_RUNS = 200;
const TIMEOUT_MS = 60_000;

const fn: PhotoFn = (pixels, options) =>
  photoToSprite(pixels as PixelBuffer, options as PhotoOptions | undefined);

// Hostile values in the pixels slot, the options slot, or both. The mixed cases keep the other
// slot valid, so a hostile value is not hidden behind an error from the slot next to it.
const arbHostileCall: fc.Arbitrary<readonly [unknown, unknown]> = fc.oneof(
  fc.tuple(arbHostilePixels, arbHostileOptions),
  arbPixelInput.chain(({ pixels }) =>
    arbHostileOptions.map((options): readonly [unknown, unknown] => [pixels, options]),
  ),
  arbPixelInput.chain(({ options }) =>
    arbHostilePixels.map((pixels): readonly [unknown, unknown] => [pixels, options]),
  ),
);

describe("CS-P1: a photo can never break the pipeline", () => {
  it(
    "CS-P1 well-formed input gives a well-formed, deterministic, unmutated sprite",
    () => {
      fc.assert(
        fc.property(arbPixelInput, ({ pixels, options }) => {
          checkPhotoContract(fn, pixels, options);
        }),
        { numRuns: NUM_RUNS },
      );
    },
    TIMEOUT_MS,
  );

  it(
    "CS-P1 hostile input never throws and gives ok or a known error code",
    () => {
      fc.assert(
        fc.property(arbHostileCall, ([pixels, options]) => {
          checkNeverThrows(fn, pixels, options);
        }),
        { numRuns: NUM_RUNS },
      );
    },
    TIMEOUT_MS,
  );
});

// Guards the generators: if they stop reaching the hard corners, the property goes quiet.
describe("CS-P1 generator coverage", () => {
  const samples = fc.sample(arbPixelInput, { numRuns: 600, seed: 20_260_101 });

  it("CS-P1 generator reaches tiny, thin, and uniform photos in both array kinds", () => {
    expect(samples.some(({ pixels }) => pixels.width === 1 && pixels.height === 1)).toBe(true);
    expect(samples.some(({ pixels }) => pixels.width < 8 && pixels.height < 8)).toBe(true);
    expect(samples.some(({ pixels }) => pixels.height === 1 && pixels.width >= 100)).toBe(true);
    expect(samples.some(({ pixels }) => pixels.width === 1 && pixels.height >= 100)).toBe(true);
    expect(samples.some(({ pixels }) => pixels.data instanceof Uint8ClampedArray)).toBe(true);
    expect(
      samples.some(
        ({ pixels }) =>
          pixels.data instanceof Uint8Array && !(pixels.data instanceof Uint8ClampedArray),
      ),
    ).toBe(true);
    expect(samples.some(({ pixels }) => pixels.data.every((byte) => byte === 0))).toBe(true);
    expect(samples.some(({ pixels }) => pixels.data.every((byte) => byte === 255))).toBe(true);
    expect(
      samples.some(({ pixels }) => {
        for (let i = 3; i < pixels.data.length; i += 4) if (pixels.data[i] !== 0) return false;
        return true;
      }),
    ).toBe(true);
  });

  it("CS-P1 generator reaches every option shape and keeps each crop inside the photo", () => {
    const optionsOf = samples.map(({ options }) => options);
    expect(optionsOf.some((options) => options === undefined)).toBe(true);
    expect(optionsOf.some((options) => options?.size === 8)).toBe(true);
    expect(optionsOf.some((options) => options?.size === 16)).toBe(true);
    expect(optionsOf.some((options) => options !== undefined && !("size" in options))).toBe(true);
    expect(optionsOf.some((options) => options?.visibleShadesOnly === true)).toBe(true);
    expect(optionsOf.some((options) => options?.visibleShadesOnly === false)).toBe(true);
    expect(optionsOf.some((options) => options?.crop !== undefined)).toBe(true);
    for (const { pixels, options } of samples) {
      expect(pixels.data.length).toBe(pixels.width * pixels.height * 4);
      const crop = options?.crop;
      if (crop === undefined) continue;
      expect(crop.side).toBeGreaterThanOrEqual(1);
      expect(crop.x).toBeGreaterThanOrEqual(0);
      expect(crop.y).toBeGreaterThanOrEqual(0);
      expect(crop.x + crop.side).toBeLessThanOrEqual(pixels.width);
      expect(crop.y + crop.side).toBeLessThanOrEqual(pixels.height);
    }
  });

  it("CS-P1 hostile generators reach null, throwing reads, and oversized claims", () => {
    const hostilePixels = fc.sample(arbHostilePixels, { numRuns: 3000, seed: 20_260_102 });
    const hostileOptions = fc.sample(arbHostileOptions, { numRuns: 3000, seed: 20_260_103 });
    // Reads a property the way the pipeline does: a throw is reported as "threw".
    const read = (value: unknown, key: string): unknown => {
      if (typeof value !== "object" || value === null) return undefined;
      try {
        return (value as Record<string, unknown>)[key];
      } catch {
        return "threw";
      }
    };
    expect(hostilePixels).toContain(null);
    expect(hostilePixels).toContain(undefined);
    expect(hostilePixels.some((value) => read(value, "width") === "threw")).toBe(true);
    expect(hostilePixels.some((value) => read(value, "data") === "threw")).toBe(true);
    expect(
      hostilePixels.some((value) => {
        const width = read(value, "width");
        return typeof width === "number" && width > 16_777_216;
      }),
    ).toBe(true);
    expect(hostileOptions).toContain(null);
    expect(hostileOptions).toContain(undefined);
    expect(hostileOptions.some((value) => read(value, "crop") === "threw")).toBe(true);
    expect(hostileOptions.some((value) => read(value, "size") === "8")).toBe(true);
    expect(hostileOptions.some((value) => read(value, "size") === 7)).toBe(true);
  });
});

// The checks must fail on a function that breaks the contract. Without these cases a check that
// accepts everything would let CS-P1 pass for any implementation.
describe("CS-P1 contract checks reject broken functions", () => {
  const pixels: PixelBuffer = { width: 2, height: 2, data: new Uint8Array(16).fill(200) };
  const shadeTile = (shade: number): number[] => new Array<number>(64).fill(shade);
  const sprite = (size: 8 | 16, shade: number) => ({
    ok: true,
    value: { size, tiles: Array.from({ length: size === 8 ? 1 : 4 }, () => shadeTile(shade)) },
  });
  const flagOf = (options: unknown): boolean =>
    (options as { visibleShadesOnly?: boolean } | undefined)?.visibleShadesOnly === true;
  const sizeOf = (options: unknown): 8 | 16 =>
    (options as { size?: 8 | 16 } | undefined)?.size ?? 16;
  // A reference stand-in that meets the contract: 0 normally, 1 when only visible shades are allowed.
  const good: PhotoFn = (_pixels, options) => sprite(sizeOf(options), flagOf(options) ? 1 : 0);
  const run = (candidate: PhotoFn, options?: PhotoOptions) => () =>
    checkPhotoContract(candidate, { ...pixels, data: pixels.data.slice() }, options);

  it("CS-P1 the contract check accepts a function that meets the contract", () => {
    expect(run(good)).not.toThrow();
    expect(run(good, { size: 8 })).not.toThrow();
    expect(run(good, { size: 16, visibleShadesOnly: true })).not.toThrow();
  });

  it("CS-P1 the contract check rejects an error result for valid input", () => {
    expect(run(() => ({ ok: false, error: { code: "bad_data" } }))).toThrow();
  });

  it("CS-P1 the contract check rejects a wrong size or tile count", () => {
    expect(run((_p, options) => sprite(8, flagOf(options) ? 1 : 0), { size: 16 })).toThrow();
    expect(run((_p, options) => sprite(16, flagOf(options) ? 1 : 0), { size: 8 })).toThrow();
    expect(
      run((_p, options) => ({
        ok: true,
        value: { size: 16, tiles: [shadeTile(flagOf(options) ? 1 : 0)] },
      })),
    ).toThrow();
  });

  it("CS-P1 the contract check rejects tiles that are not 64 integer shades from 0 to 3", () => {
    // Each tile is a fresh copy, so only the shade values can make the check fail.
    const withTile =
      (tile: number[]): PhotoFn =>
      (_p, options) => ({
        ok: true,
        value: {
          size: sizeOf(options),
          tiles: Array.from({ length: sizeOf(options) === 8 ? 1 : 4 }, () => tile.slice()),
        },
      });
    expect(run(withTile(shadeTile(4)))).toThrow();
    expect(run(withTile(shadeTile(-1)))).toThrow();
    expect(run(withTile(shadeTile(1.5)))).toThrow();
    expect(run(withTile(shadeTile(Number.NaN)))).toThrow();
    expect(run(withTile(new Array<number>(63).fill(1)))).toThrow();
    expect(run(withTile(new Array<number>(65).fill(1)))).toThrow();
  });

  it("CS-P1 the contract check rejects shade 0 when visibleShadesOnly is true", () => {
    expect(run(() => sprite(16, 0), { visibleShadesOnly: true })).toThrow();
  });

  it("CS-P1 the contract check rejects a visibleShadesOnly output that is not the lifted output", () => {
    // Shade 2 for both flags is a correct lift (no 0 to replace), so it passes.
    expect(run(() => sprite(16, 2), { visibleShadesOnly: true })).not.toThrow();
    // Shade 0 without the flag and 2 with it: the true output is not the false output with 0 -> 1.
    const wrongLift: PhotoFn = (_p, options) => sprite(sizeOf(options), flagOf(options) ? 2 : 0);
    expect(run(wrongLift)).toThrow();
  });

  it("CS-P1 the contract check rejects a function that is not deterministic", () => {
    let calls = 0;
    const drifting: PhotoFn = (_p, options) => {
      calls++;
      return sprite(sizeOf(options), flagOf(options) ? 1 : calls % 2 === 0 ? 2 : 3);
    };
    expect(run(drifting)).toThrow();
  });

  it("CS-P1 the contract check rejects a function that writes to the pixel data", () => {
    const writer: PhotoFn = (p, options) => {
      (p as PixelBuffer).data[0] = 7;
      return good(p, options);
    };
    expect(run(writer)).toThrow();
  });

  it("CS-P1 the contract check rejects a function that writes to the options", () => {
    const writer: PhotoFn = (p, options) => {
      if (typeof options === "object" && options !== null) {
        (options as { size?: number }).size = 8;
      }
      return good(p, options);
    };
    expect(run(writer, { size: 16 })).toThrow();
  });

  it("CS-P1 the contract check rejects a function that adds a key to the pixel object", () => {
    const extender: PhotoFn = (p, options) => {
      (p as unknown as { extra: number }).extra = 1;
      return good(p, options);
    };
    expect(run(extender)).toThrow();
  });

  it("CS-P1 the contract check rejects tiles that share memory with the input data", () => {
    const aliasing: PhotoFn = (p) => ({
      ok: true,
      value: { size: 8, tiles: [new Uint8Array((p as PixelBuffer).data.buffer, 0, 64)] },
    });
    const bigPixels: PixelBuffer = { width: 4, height: 4, data: new Uint8Array(64) };
    expect(() => checkPhotoContract(aliasing, bigPixels, { size: 8 })).toThrow();
  });

  it("CS-P1 the never-throws check accepts an ok sprite and every known error code", () => {
    expect(() => checkNeverThrows(good, null, null)).not.toThrow();
    for (const code of [
      "bad_dimensions",
      "too_many_pixels",
      "bad_data",
      "bad_data_length",
      "bad_options",
      "bad_crop",
    ]) {
      expect(() =>
        checkNeverThrows(() => ({ ok: false, error: { code } }), null, null),
      ).not.toThrow();
    }
  });

  it("CS-P1 the never-throws check rejects a throw, an unknown code, and a malformed result", () => {
    expect(() =>
      checkNeverThrows(
        () => {
          throw new Error("boom");
        },
        null,
        null,
      ),
    ).toThrow();
    expect(() =>
      checkNeverThrows(() => ({ ok: false, error: { code: "exploded" } }), null, null),
    ).toThrow();
    expect(() => checkNeverThrows(() => ({ ok: false }), null, null)).toThrow();
    expect(() => checkNeverThrows(() => undefined, null, null)).toThrow();
    expect(() => checkNeverThrows(() => "ok", null, null)).toThrow();
    expect(() => checkNeverThrows(() => sprite(8, 5), null, null)).toThrow();
    expect(() =>
      checkNeverThrows(() => ({ ok: true, value: { size: 12, tiles: [] } }), null, null),
    ).toThrow();
  });
});
