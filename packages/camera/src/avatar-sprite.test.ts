import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { avatarFrames } from "./avatar-sprite";
import {
  COLOR_WORDS,
  DEFAULT_TRAITS,
  HAIR_STYLES,
  MARKINGS,
  SKINS,
  SUBJECTS,
  TOPS,
} from "./avatar-traits";
import type { SpriteSize } from "./types";

const arbTraits = fc.record({
  subject: fc.constantFrom(...SUBJECTS),
  hair: fc.constantFrom(...HAIR_STYLES),
  hairColor: fc.constantFrom(...COLOR_WORDS),
  skin: fc.constantFrom(...SKINS),
  beard: fc.boolean(),
  glasses: fc.boolean(),
  top: fc.constantFrom(...TOPS),
  topColor: fc.constantFrom(...COLOR_WORDS),
  fur: fc.constantFrom(...COLOR_WORDS),
  markings: fc.constantFrom(...MARKINGS),
});
const arbSize = fc.constantFrom<SpriteSize>(8, 16);

describe("avatarFrames", () => {
  it("AV-P1 gives two valid, different, repeatable frames that show something, for every trait set", () => {
    fc.assert(
      fc.property(arbTraits, arbSize, (traits, size) => {
        const frames = avatarFrames(traits, size);
        expect(frames).toHaveLength(2);
        for (const frame of frames) {
          expect(frame.size).toBe(size);
          expect(frame.tiles).toHaveLength(size === 8 ? 1 : 4);
          let visible = 0;
          let bad = 0;
          for (const tile of frame.tiles) {
            expect(tile).toHaveLength(64);
            for (const shade of tile) {
              if (!Number.isInteger(shade) || shade < 0 || shade > 3) bad++;
              if (shade !== 0) visible++;
            }
          }
          // One assertion per frame, not per pixel: this runs hundreds of times.
          expect(bad).toBe(0);
          // Big enough to be seen: a quarter of an 8 sprite, a sixth of a 16 sprite.
          expect(visible).toBeGreaterThanOrEqual(size === 8 ? 16 : 40);
        }
        expect(frames[0]).not.toEqual(frames[1]);
        expect(avatarFrames(traits, size)).toEqual(frames);
      }),
      { numRuns: 300 },
    );
  }, 30_000);

  it("keeps the corners transparent, so the background shows around the hero", () => {
    const [frame] = avatarFrames(DEFAULT_TRAITS, 16);
    expect(frame.tiles[0]?.[0]).toBe(0);
    expect(frame.tiles[3]?.[63]).toBe(0);
  });

  it("repairs junk traits instead of throwing", () => {
    expect(() => avatarFrames(null, 16)).not.toThrow();
    expect(avatarFrames({ subject: "cat", fur: "nonsense" }, 8)).toHaveLength(2);
  });

  it("hair stays visible against skin of the same shade", () => {
    // Light skin is shade 1 and yellow hair is shade 1. The hair must still differ.
    const [frame] = avatarFrames(
      { ...DEFAULT_TRAITS, hair: "short", hairColor: "yellow", skin: "light" },
      16,
    );
    const shades = new Set(frame.tiles.flatMap((t) => Array.from(t)));
    expect(shades.has(2) || shades.has(3)).toBe(true);
    expect(shades.has(1)).toBe(true);
  });
});
