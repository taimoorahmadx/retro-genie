// Unit tests for the tile format, pinned to one hand-written tile whose bytes are
// spelled out below. The layout is linear: row-major, 4 pixels per byte, first
// pixel in the high 2 bits, so a row is 2 bytes.
// Spec: console-runtime, task 6.1. Requirements 3.1, 3.3.
import { describe, expect, it } from "vitest";
import { LIMITS } from "./limits";
import { flipPixelsX, flipPixelsY, packTile, tilePixel, unpackTile } from "./tile";

// Each row lists 8 shades. The comment on each byte pair shows how they group:
// shades a b c d pack to (a << 6) | (b << 4) | (c << 2) | d.
const ROWS: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 0, 1, 2, 3], // 0b00_01_10_11 = 0x1B, 0x1B
  [3, 3, 3, 3, 0, 0, 0, 0], // 0xFF, 0x00
  [1, 0, 0, 0, 0, 0, 0, 2], // 0b01_00_00_00 = 0x40, 0b00_00_00_10 = 0x02
  [2, 2, 2, 2, 2, 2, 2, 2], // 0xAA, 0xAA
  [3, 0, 3, 0, 3, 0, 3, 0], // 0b11_00_11_00 = 0xCC, 0xCC
  [0, 0, 0, 0, 0, 0, 0, 0], // 0x00, 0x00
  [1, 1, 1, 1, 1, 1, 1, 1], // 0x55, 0x55
  [3, 2, 1, 0, 0, 1, 2, 3], // 0b11_10_01_00 = 0xE4, 0b00_01_10_11 = 0x1B
];

const TILE_BYTES = Uint8Array.from([
  0x1b, 0x1b, 0xff, 0x00, 0x40, 0x02, 0xaa, 0xaa, 0xcc, 0xcc, 0x00, 0x00, 0x55, 0x55, 0xe4, 0x1b,
]);

const TILE_PIXELS = Uint8Array.from(ROWS.flat());

const FLIPPED_X = Uint8Array.from(ROWS.flatMap((row) => [...row].reverse()));
const FLIPPED_Y = Uint8Array.from([...ROWS].reverse().flat());

describe("test fixture", () => {
  it("is 8 rows of 8 shades and 16 bytes", () => {
    expect(ROWS.length).toBe(LIMITS.tileSize);
    for (const row of ROWS) expect(row.length).toBe(LIMITS.tileSize);
    expect(TILE_PIXELS.length).toBe(LIMITS.tileSize * LIMITS.tileSize);
    expect(TILE_BYTES.length).toBe(LIMITS.tileBytes);
  });
});

describe("unpackTile", () => {
  it("unpacks the hand-written tile to its 64 pixels", () => {
    const pixels = unpackTile(TILE_BYTES);
    expect(pixels).toBeInstanceOf(Uint8Array);
    expect(pixels.length).toBe(64);
    expect(Array.from(pixels)).toEqual(Array.from(TILE_PIXELS));
  });

  it("puts the first pixel of each byte in the high 2 bits", () => {
    const pixels = unpackTile(Uint8Array.from([0b11_10_01_00, ...new Array(15).fill(0)]));
    expect(Array.from(pixels.slice(0, 4))).toEqual([3, 2, 1, 0]);
    expect(Array.from(pixels.slice(4))).toEqual(new Array(60).fill(0));
  });

  it("reads the tile at a byte offset", () => {
    const bank = new Uint8Array(48);
    bank.fill(0xff, 0, 16);
    bank.set(TILE_BYTES, 16);
    bank.fill(0xaa, 32, 48);
    expect(Array.from(unpackTile(bank, 16))).toEqual(Array.from(TILE_PIXELS));
    expect(Array.from(unpackTile(bank, 0))).toEqual(new Array(64).fill(3));
    expect(Array.from(unpackTile(bank, 32))).toEqual(new Array(64).fill(2));
  });

  it("defaults the offset to 0", () => {
    const bank = new Uint8Array(32);
    bank.set(TILE_BYTES, 0);
    bank.fill(0xff, 16, 32);
    expect(Array.from(unpackTile(bank))).toEqual(Array.from(unpackTile(bank, 0)));
    expect(Array.from(unpackTile(bank))).toEqual(Array.from(TILE_PIXELS));
  });

  it("returns a new array and leaves the bytes unchanged", () => {
    const bytes = Uint8Array.from(TILE_BYTES);
    const pixels = unpackTile(bytes);
    pixels.fill(0);
    expect(Array.from(bytes)).toEqual(Array.from(TILE_BYTES));
  });

  it("returns only shades 0 to 3 for any byte value", () => {
    const pixels = unpackTile(new Uint8Array(16).fill(0xff));
    expect(Array.from(pixels)).toEqual(new Array(64).fill(3));
  });
});

describe("packTile", () => {
  it("packs the hand-written pixels to the spelled-out bytes", () => {
    const bytes = packTile(TILE_PIXELS);
    expect(bytes).toBeInstanceOf(Uint8Array);
    expect(bytes.length).toBe(16);
    expect(Array.from(bytes)).toEqual(Array.from(TILE_BYTES));
  });

  it("accepts a plain number array", () => {
    const bytes = packTile(ROWS.flat());
    expect(Array.from(bytes)).toEqual(Array.from(TILE_BYTES));
  });

  it("keeps only the low 2 bits of each pixel", () => {
    // 4..7 wrap to 0..3, and 255 and -1 have both low bits set.
    const pixels = new Array<number>(64).fill(0);
    pixels[0] = 4;
    pixels[1] = 5;
    pixels[2] = 6;
    pixels[3] = 7;
    pixels[4] = 255;
    pixels[5] = -1;
    pixels[6] = 256;
    pixels[7] = 0b1110;
    const bytes = packTile(pixels);
    expect(bytes[0]).toBe(0b00_01_10_11);
    expect(bytes[1]).toBe(0b11_11_00_10);
    expect(Array.from(bytes.slice(2))).toEqual(new Array(14).fill(0));
  });

  it("does not modify its input", () => {
    const pixels = Uint8Array.from(TILE_PIXELS);
    packTile(pixels);
    expect(Array.from(pixels)).toEqual(Array.from(TILE_PIXELS));
  });
});

describe("tilePixel", () => {
  it("reads every pixel of a tile from the start of a bank", () => {
    for (let py = 0; py < LIMITS.tileSize; py++) {
      for (let px = 0; px < LIMITS.tileSize; px++) {
        expect(tilePixel(TILE_BYTES, 0, px, py)).toBe(ROWS[py]?.[px]);
      }
    }
  });

  it("reads tile t from byte 16 * t", () => {
    const bank = new Uint8Array(48);
    bank.fill(0xff, 0, 16);
    bank.set(TILE_BYTES, 16);
    bank.fill(0xaa, 32, 48);
    for (let py = 0; py < LIMITS.tileSize; py++) {
      for (let px = 0; px < LIMITS.tileSize; px++) {
        expect(tilePixel(bank, 0, px, py)).toBe(3);
        expect(tilePixel(bank, 1, px, py)).toBe(ROWS[py]?.[px]);
        expect(tilePixel(bank, 2, px, py)).toBe(2);
      }
    }
  });

  it("agrees with unpackTile on the same tile", () => {
    const pixels = unpackTile(TILE_BYTES);
    for (let i = 0; i < 64; i++) {
      expect(tilePixel(TILE_BYTES, 0, i & 7, i >> 3)).toBe(pixels[i]);
    }
  });
});

describe("flipPixelsX", () => {
  it("mirrors every row of the hand-written tile", () => {
    const flipped = flipPixelsX(TILE_PIXELS);
    expect(flipped.length).toBe(64);
    expect(Array.from(flipped)).toEqual(Array.from(FLIPPED_X));
  });

  it("returns the original pixels when applied twice", () => {
    expect(Array.from(flipPixelsX(flipPixelsX(TILE_PIXELS)))).toEqual(Array.from(TILE_PIXELS));
  });

  it("returns a new array and leaves its input unchanged", () => {
    const pixels = Uint8Array.from(TILE_PIXELS);
    const flipped = flipPixelsX(pixels);
    expect(flipped).not.toBe(pixels);
    expect(Array.from(pixels)).toEqual(Array.from(TILE_PIXELS));
  });
});

describe("flipPixelsY", () => {
  it("reverses the order of the rows of the hand-written tile", () => {
    const flipped = flipPixelsY(TILE_PIXELS);
    expect(flipped.length).toBe(64);
    expect(Array.from(flipped)).toEqual(Array.from(FLIPPED_Y));
  });

  it("returns the original pixels when applied twice", () => {
    expect(Array.from(flipPixelsY(flipPixelsY(TILE_PIXELS)))).toEqual(Array.from(TILE_PIXELS));
  });

  it("returns a new array and leaves its input unchanged", () => {
    const pixels = Uint8Array.from(TILE_PIXELS);
    const flipped = flipPixelsY(pixels);
    expect(flipped).not.toBe(pixels);
    expect(Array.from(pixels)).toEqual(Array.from(TILE_PIXELS));
  });
});

describe("flipPixelsX and flipPixelsY together", () => {
  it("flipping both axes reverses all 64 pixels, in either order", () => {
    const reversed = Array.from(TILE_PIXELS).reverse();
    expect(Array.from(flipPixelsY(flipPixelsX(TILE_PIXELS)))).toEqual(reversed);
    expect(Array.from(flipPixelsX(flipPixelsY(TILE_PIXELS)))).toEqual(reversed);
  });
});
