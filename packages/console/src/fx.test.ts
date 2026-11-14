// Pins design.md "Fixed-point math (R8)": Q23.8 in an int32, arguments read
// with ToInt32, exact results floored toward negative infinity, then clamped.
// Spec: console-runtime, task 3.1. Requirements 8.1, 8.2, 8.3.
import { describe, expect, it } from "vitest";
import { FX_MAX, FX_MIN, FX_ONE, fxAdd, fxDiv, fxFloor, fxFromInt, fxMul, fxSub } from "./fx";

const MAX = 2_147_483_647;
const MIN = -2_147_483_648;

describe("fixed-point constants (R8.1)", () => {
  it("FX_ONE is 256 (8 fraction bits)", () => {
    expect(FX_ONE).toBe(256);
  });

  it("FX_MAX and FX_MIN are the int32 extremes", () => {
    expect(FX_MAX).toBe(MAX);
    expect(FX_MIN).toBe(MIN);
  });
});

describe("fxFromInt", () => {
  it.each([
    [0, 0],
    [1, 256],
    [-1, -256],
    [8_388_607, 2_147_483_392],
    [-8_388_608, MIN],
  ])("fxFromInt(%d) is %d", (n, expected) => {
    expect(fxFromInt(n)).toBe(expected);
  });

  it("saturates instead of wrapping", () => {
    expect(fxFromInt(8_388_608)).toBe(MAX);
    expect(fxFromInt(-8_388_609)).toBe(MIN);
    expect(fxFromInt(MAX)).toBe(MAX);
    expect(fxFromInt(MIN)).toBe(MIN);
  });

  it("reads its argument with ToInt32", () => {
    expect(fxFromInt(1.9)).toBe(256);
    expect(fxFromInt(4_294_967_296 + 1)).toBe(256);
    expect(fxFromInt(Number.NaN)).toBe(0);
  });
});

describe("fxFloor", () => {
  it.each([
    [0, 0],
    [1, 0],
    [255, 0],
    [256, 1],
    [511, 1],
    [-1, -1],
    [-256, -1],
    [-257, -2],
    [MAX, 8_388_607],
    [MIN, -8_388_608],
  ])("fxFloor(%d) is %d", (a, expected) => {
    expect(fxFloor(a)).toBe(expected);
  });

  it("reads its argument with ToInt32", () => {
    expect(fxFloor(511.9)).toBe(1);
    expect(fxFloor(-1.5)).toBe(-1);
  });
});

describe("fxAdd and fxSub (R8.2)", () => {
  it("adds and subtracts exactly in range", () => {
    expect(fxAdd(0, 0)).toBe(0);
    expect(fxAdd(1, 1)).toBe(2);
    expect(fxAdd(-1, 1)).toBe(0);
    expect(fxAdd(MAX, MIN)).toBe(-1);
    expect(fxSub(0, 1)).toBe(-1);
    expect(fxSub(-1, -1)).toBe(0);
    expect(fxSub(MIN, MIN)).toBe(0);
  });

  it("saturates at the int32 extremes", () => {
    expect(fxAdd(MAX, 1)).toBe(MAX);
    expect(fxAdd(MAX, MAX)).toBe(MAX);
    expect(fxAdd(MIN, -1)).toBe(MIN);
    expect(fxAdd(MIN, MIN)).toBe(MIN);
    expect(fxSub(MIN, 1)).toBe(MIN);
    expect(fxSub(MAX, -1)).toBe(MAX);
    expect(fxSub(0, MIN)).toBe(MAX);
  });

  it("reads its arguments with ToInt32", () => {
    expect(fxAdd(2_147_483_648, 0)).toBe(MIN);
    expect(fxAdd(1.7, 1.7)).toBe(2);
    expect(fxSub(4_294_967_296 + 5, 0)).toBe(5);
  });
});

describe("fxMul (R8.2)", () => {
  it("multiplies whole and fractional values", () => {
    expect(fxMul(0, 12_345)).toBe(0);
    expect(fxMul(256, 256)).toBe(256);
    expect(fxMul(-256, 256)).toBe(-256);
    expect(fxMul(-256, -256)).toBe(256);
    expect(fxMul(384, 384)).toBe(576); // 1.5 * 1.5 = 2.25
    expect(fxMul(-384, 384)).toBe(-576);
    expect(fxMul(-385, 256)).toBe(-385);
  });

  it("rounds toward negative infinity, not toward zero", () => {
    expect(fxMul(1, 1)).toBe(0);
    expect(fxMul(-1, 1)).toBe(-1);
    expect(fxMul(1, -1)).toBe(-1);
    expect(fxMul(-1, -1)).toBe(0);
    expect(fxMul(-3, 100)).toBe(-2); // -300 / 256 = -1.17...
    expect(fxMul(MAX, 1)).toBe(8_388_607);
    expect(fxMul(MAX, -1)).toBe(-8_388_608);
    expect(fxMul(MIN, 1)).toBe(-8_388_608);
  });

  it("is exact at the int32 extremes when no saturation happens", () => {
    expect(fxMul(MAX, 256)).toBe(MAX);
    expect(fxMul(MIN, 256)).toBe(MIN);
    expect(fxMul(MAX, -256)).toBe(-MAX);
  });

  it("is exact around the 2^26 fast-path boundary", () => {
    expect(fxMul(67_108_864 - 1, 8192)).toBe(2_147_483_616);
    expect(fxMul(-67_108_864, 8192 - 1)).toBe(-2_147_221_504);
    expect(fxMul(-134_217_728, 4096)).toBe(MIN);
  });

  it("saturates instead of wrapping", () => {
    expect(fxMul(134_217_728, 4096)).toBe(MAX); // exactly 2^31
    expect(fxMul(67_108_864, 67_108_864)).toBe(MAX);
    expect(fxMul(MAX, MAX)).toBe(MAX);
    expect(fxMul(MIN, MIN)).toBe(MAX);
    expect(fxMul(MIN, MAX)).toBe(MIN);
    expect(fxMul(MIN, -256)).toBe(MAX); // -1 * FX_MIN is 2^31
  });

  it("reads its arguments with ToInt32", () => {
    expect(fxMul(256.9, 256)).toBe(256);
    expect(fxMul(4_294_967_296 + 256, 256)).toBe(256);
  });

  // Results are int32 values, which have no negative zero. A -0 leaking out
  // would make Object.is and 1/x differ between otherwise equal states.
  it("never returns negative zero", () => {
    expect(fxMul(-256, 0)).toBe(0);
    expect(fxMul(0, -1)).toBe(0);
  });
});

describe("fxDiv (R8.2)", () => {
  it("divides whole and fractional values", () => {
    expect(fxDiv(256, 256)).toBe(256);
    expect(fxDiv(256, 512)).toBe(128);
    expect(fxDiv(1, 256)).toBe(1);
    expect(fxDiv(0, 5)).toBe(0);
    expect(fxDiv(MAX, MAX)).toBe(256);
    expect(fxDiv(MIN, MIN)).toBe(256);
  });

  it("rounds toward negative infinity, not toward zero", () => {
    expect(fxDiv(256, 768)).toBe(85); // 1/3 = 85.33 units
    expect(fxDiv(-256, 768)).toBe(-86);
    expect(fxDiv(256, -768)).toBe(-86);
    expect(fxDiv(-256, -768)).toBe(85);
    expect(fxDiv(1, 512)).toBe(0);
    expect(fxDiv(-1, 512)).toBe(-1);
    expect(fxDiv(MIN, MAX)).toBe(-257); // -256.0000001...
  });

  it("is exact at the int32 extremes when no saturation happens", () => {
    expect(fxDiv(MIN, 256)).toBe(MIN);
    expect(fxDiv(MAX, -256)).toBe(-MAX);
  });

  it("saturates instead of wrapping", () => {
    expect(fxDiv(MAX, 1)).toBe(MAX);
    expect(fxDiv(MIN, 1)).toBe(MIN);
    expect(fxDiv(MIN, -1)).toBe(MAX);
    expect(fxDiv(MIN, -256)).toBe(MAX); // FX_MIN / -1.0 is 2^31
  });

  it("divide by zero gives FX_MAX, FX_MIN, or 0 by the dividend's sign (R8.3)", () => {
    expect(fxDiv(1, 0)).toBe(MAX);
    expect(fxDiv(MAX, 0)).toBe(MAX);
    expect(fxDiv(-1, 0)).toBe(MIN);
    expect(fxDiv(MIN, 0)).toBe(MIN);
    expect(fxDiv(0, 0)).toBe(0);
  });

  it("reads its arguments with ToInt32, including the divisor", () => {
    expect(fxDiv(1, 4_294_967_296)).toBe(MAX); // divisor reads as 0
    expect(fxDiv(256.5, 256.5)).toBe(256);
    expect(fxDiv(Number.NaN, 0)).toBe(0);
  });

  it("never returns negative zero", () => {
    expect(fxDiv(0, -256)).toBe(0);
  });
});
