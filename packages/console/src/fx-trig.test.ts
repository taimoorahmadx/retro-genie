// Pins design.md "Fixed-point math (R8)", Trig: 256 angle steps per turn,
// reduced with `& 255`; SIN_TABLE holds 256 Q8 entries in [-256, 256], built
// from the first quarter (Math.round(256 * sin)) by mirroring; fxCos(a) is
// fxSin(a + 64). Math.sin is banned in src, so the known-answer quarter below
// was computed once outside src and frozen here (design section "Change
// control": the sine table is a known-answer test).
// Spec: console-runtime, task 3.3. Requirements 8.4, 8.5.
import { describe, expect, it } from "vitest";
import { buildSinTable } from "../scripts/gen-sin-table";
import { fxCos, fxSin, SIN_TABLE } from "./fx-trig";

// Math.round(256 * Math.sin((i * Math.PI) / 128)) for i = 0..64.
const QUARTER: readonly number[] = [
  0, 6, 13, 19, 25, 31, 38, 44, 50, 56, 62, 68, 74, 80, 86, 92, 98, 104, 109, 115, 121, 126, 132,
  137, 142, 147, 152, 157, 162, 167, 172, 177, 181, 185, 190, 194, 198, 202, 206, 209, 213, 216,
  220, 223, 226, 229, 231, 234, 237, 239, 241, 243, 245, 247, 248, 250, 251, 252, 253, 254, 255,
  255, 256, 256, 256,
];

// Mirror the quarter: [64, 128] is the quarter reversed, [128, 256) is the
// first half negated. `0 - v` keeps entry 128 as +0, never -0.
function expectedTable(): number[] {
  const table: number[] = [];
  for (let a = 0; a < 256; a++) {
    if (a <= 64) table.push(QUARTER[a] as number);
    else if (a <= 128) table.push(QUARTER[128 - a] as number);
    else table.push(0 - (table[a - 128] as number));
  }
  return table;
}

describe("SIN_TABLE (R8.4)", () => {
  it("has 256 entries", () => {
    expect(SIN_TABLE.length).toBe(256);
  });

  it("equals the output of scripts/gen-sin-table.ts", () => {
    const generated = buildSinTable();
    expect(generated.length).toBe(256);
    expect(Array.from(SIN_TABLE)).toEqual(Array.from(generated));
  });

  it("equals the frozen known-answer table", () => {
    expect(Array.from(SIN_TABLE)).toEqual(expectedTable());
  });

  it("holds integers in [-256, 256] with no negative zero", () => {
    for (const v of Array.from(SIN_TABLE)) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(-256);
      expect(v).toBeLessThanOrEqual(256);
      expect(Object.is(v, -0)).toBe(false);
    }
  });

  it("has the spot values sin(0) = 0, sin(64) = 256, sin(128) = 0, sin(192) = -256", () => {
    expect(SIN_TABLE[0]).toBe(0);
    expect(SIN_TABLE[64]).toBe(256);
    expect(SIN_TABLE[128]).toBe(0);
    expect(SIN_TABLE[192]).toBe(-256);
  });
});

describe("fxSin and fxCos (R8.4)", () => {
  it("fxSin reads the table for angles 0..255", () => {
    for (let a = 0; a < 256; a++) {
      expect(fxSin(a)).toBe(SIN_TABLE[a]);
    }
  });

  it("fxSin spot values", () => {
    expect(fxSin(0)).toBe(0);
    expect(fxSin(32)).toBe(181);
    expect(fxSin(64)).toBe(256);
    expect(fxSin(128)).toBe(0);
    expect(fxSin(192)).toBe(-256);
  });

  it("fxSin takes the angle modulo one turn (& 255), including negatives", () => {
    expect(fxSin(256)).toBe(0);
    expect(fxSin(320)).toBe(256);
    expect(fxSin(-64)).toBe(-256);
    expect(fxSin(-192)).toBe(256);
    expect(fxSin(-1)).toBe(SIN_TABLE[255]);
    expect(fxSin(1000)).toBe(SIN_TABLE[1000 & 255]);
    expect(fxSin(2_147_483_647)).toBe(SIN_TABLE[255]);
    expect(fxSin(-2_147_483_648)).toBe(SIN_TABLE[0]);
  });

  it("fxCos(a) equals fxSin(a + 64)", () => {
    for (let a = -300; a < 300; a++) {
      expect(fxCos(a)).toBe(fxSin(a + 64));
    }
  });

  it("fxCos spot values", () => {
    expect(fxCos(0)).toBe(256);
    expect(fxCos(64)).toBe(0);
    expect(fxCos(128)).toBe(-256);
    expect(fxCos(192)).toBe(0);
    expect(fxCos(-64)).toBe(0);
  });

  it("returns +0, never -0, at the zero crossings", () => {
    expect(Object.is(fxSin(128), 0)).toBe(true);
    expect(Object.is(fxCos(64), 0)).toBe(true);
    expect(Object.is(fxCos(192), 0)).toBe(true);
  });
});
