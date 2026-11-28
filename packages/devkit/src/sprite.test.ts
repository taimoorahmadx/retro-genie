import { LIMITS, packTile } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import { type GridError, gridToTile, TileBankBuilder } from "./sprite";

const VALID_GRID = [
  "01230123",
  "32103210",
  "00112233",
  "33221100",
  "01010101",
  "23232323",
  "00001111",
  "22223333",
] as const;

describe("gridToTile", () => {
  it("packs a valid 8x8 grid to the same 16 bytes as packTile", () => {
    const expectedPixels = VALID_GRID.flatMap((row) => Array.from(row, (ch) => Number(ch)));
    const expected = packTile(expectedPixels);

    const result = gridToTile(VALID_GRID);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toBeInstanceOf(Uint8Array);
      expect(result.value.length).toBe(LIMITS.tileBytes);
      expect(Array.from(result.value)).toEqual(Array.from(expected));
    }
  });

  it("rejects a grid with 7 rows and reports row: -1", () => {
    const shortGrid = VALID_GRID.slice(0, 7);
    const result = gridToTile(shortGrid);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const err: GridError = result.error;
      expect(err.row).toBe(-1);
      expect(err.reason.length).toBeGreaterThan(0);
    }
  });

  it("rejects a row of 9 characters and reports the first bad cell", () => {
    const grid: string[] = [...VALID_GRID];
    grid[2] = "012301230";
    const result = gridToTile(grid);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.row).toBe(2);
      expect(result.error.col).toBe(8);
      expect(result.error.reason.length).toBeGreaterThan(0);
    }
  });

  it("rejects a character '4' and reports its row and column", () => {
    const grid: string[] = [...VALID_GRID];
    grid[4] = "01240123";
    const result = gridToTile(grid);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.row).toBe(4);
      expect(result.error.col).toBe(3);
      expect(result.error.reason.length).toBeGreaterThan(0);
    }
  });
});

describe("TileBankBuilder", () => {
  function makeTile(fill: number): Uint8Array {
    return packTile(new Array(LIMITS.tileSize * LIMITS.tileSize).fill(fill & 3));
  }

  function makeUniqueTile(index: number): Uint8Array {
    const pixels = new Array(LIMITS.tileSize * LIMITS.tileSize).fill(0);
    // Encode index in the first 4 pixels (2 bits each = 8 bits, 0..255).
    pixels[0] = index & 3;
    pixels[1] = (index >> 2) & 3;
    pixels[2] = (index >> 4) & 3;
    pixels[3] = (index >> 6) & 3;
    return packTile(pixels);
  }

  it("returns the same index for an identical tile and builds bank bytes in index order", () => {
    const builder = new TileBankBuilder();
    const tileA = makeTile(1);
    const tileB = makeTile(2);
    const tileACopy = new Uint8Array(tileA);

    const r0 = builder.add(tileA);
    const r1 = builder.add(tileB);
    const r2 = builder.add(tileACopy);

    expect(r0).toEqual({ ok: true, value: 0 });
    expect(r1).toEqual({ ok: true, value: 1 });
    expect(r2).toEqual({ ok: true, value: 0 });

    const bank = builder.build();
    expect(bank.length).toBe(2 * LIMITS.tileBytes);
    expect(Array.from(bank.subarray(0, LIMITS.tileBytes))).toEqual(Array.from(tileA));
    expect(Array.from(bank.subarray(LIMITS.tileBytes, 2 * LIMITS.tileBytes))).toEqual(
      Array.from(tileB),
    );
  });

  it("returns an error without adding when the bank is full (LIMITS.tileBankMax)", () => {
    const builder = new TileBankBuilder();
    for (let i = 0; i < LIMITS.tileBankMax; i++) {
      const res = builder.add(makeUniqueTile(i));
      expect(res).toEqual({ ok: true, value: i });
    }

    // Adding a duplicate at capacity still succeeds with its existing index.
    expect(builder.add(makeUniqueTile(0))).toEqual({ ok: true, value: 0 });

    // Adding a new distinct tile beyond tileBankMax fails without growing the bank.
    const extra = packTile([1, 0, 0, 0, 3]);
    const overflow = builder.add(extra);
    expect(overflow.ok).toBe(false);
    expect(builder.build().length).toBe(LIMITS.tileBankMax * LIMITS.tileBytes);
  });
});
