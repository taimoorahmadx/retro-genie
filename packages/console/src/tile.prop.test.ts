// CR-P4: tile pack round trip.
// design.md, Correctness Properties, "Property 4: Tile pack round trip" (ID CR-P4):
// for any 64 shades p, unpackTile(packTile(p)) equals p; for any 16 bytes b,
// packTile(unpackTile(b)) equals b. Every byte pattern is a valid tile, so both
// directions must be exact inverses.
// Spec: console-runtime, task 6.2. Requirements 3.2.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LIMITS } from "./limits";
import { arbTileBank, arbTileBytes, arbTilePixels } from "./testing";
import { packTile, unpackTile } from "./tile";

const NUM_RUNS = 1_000;
const BANK_TILES = 4;

describe("CR-P4: tile pack round trip", () => {
  it("CR-P4: unpackTile(packTile(p)) equals p for any 64 shades", () => {
    fc.assert(
      fc.property(arbTilePixels, (pixels) => {
        const packed = packTile(pixels);
        expect(packed).toBeInstanceOf(Uint8Array);
        expect(packed.length).toBe(LIMITS.tileBytes);
        const unpacked = unpackTile(packed);
        expect(unpacked).toBeInstanceOf(Uint8Array);
        expect(Array.from(unpacked)).toEqual(Array.from(pixels));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P4: packTile(unpackTile(b)) equals b for any 16 bytes", () => {
    fc.assert(
      fc.property(arbTileBytes, (bytes) => {
        const unpacked = unpackTile(bytes);
        expect(unpacked.length).toBe(LIMITS.tileSize * LIMITS.tileSize);
        expect(Array.from(packTile(unpacked))).toEqual(Array.from(bytes));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P4: unpacking at a tile offset in a bank round-trips that tile's bytes", () => {
    fc.assert(
      fc.property(
        arbTileBank(BANK_TILES),
        fc.integer({ min: 0, max: BANK_TILES - 1 }),
        (bank, t) => {
          const start = t * LIMITS.tileBytes;
          const expected = Array.from(bank.subarray(start, start + LIMITS.tileBytes));
          expect(Array.from(packTile(unpackTile(bank, start)))).toEqual(expected);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P4: round trips do not mutate their inputs", () => {
    fc.assert(
      fc.property(arbTilePixels, arbTileBytes, (pixels, bytes) => {
        const pixelsBefore = Array.from(pixels);
        const bytesBefore = Array.from(bytes);
        unpackTile(packTile(pixels));
        packTile(unpackTile(bytes));
        expect(Array.from(pixels)).toEqual(pixelsBefore);
        expect(Array.from(bytes)).toEqual(bytesBefore);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
