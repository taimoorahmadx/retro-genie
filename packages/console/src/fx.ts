// Q23.8 fixed-point math in an int32. Spec: console-runtime, task 3.1 (design "Fixed-point math").
// Arguments are read with ToInt32 (`| 0`), results are floored toward negative
// infinity, then clamped to the int32 range. Saturating keeps a runaway value
// pinned at the edge instead of wrapping it to the far side of the screen.

export const FX_ONE = 256;
export const FX_MAX = 2_147_483_647;
export const FX_MIN = -2_147_483_648;

const FX_BITS = 8;
const FX_MAX_BIG = BigInt(FX_MAX);
const FX_MIN_BIG = BigInt(FX_MIN);

// `| 0` after clamping turns -0 into +0. Results are int32 values, and a stray
// -0 would make Object.is and 1/x disagree between equal game states.
function clamp(v: number): number {
  if (v > FX_MAX) return FX_MAX;
  if (v < FX_MIN) return FX_MIN;
  return v | 0;
}

export function fxFromInt(n: number): number {
  return clamp((n | 0) * FX_ONE);
}

export function fxFloor(a: number): number {
  return (a | 0) >> FX_BITS;
}

export function fxAdd(a: number, b: number): number {
  return clamp((a | 0) + (b | 0));
}

export function fxSub(a: number, b: number): number {
  return clamp((a | 0) - (b | 0));
}

// The product of two int32 values can reach 2^62, past the 2^53 limit where
// doubles stay exact. When the double product is within that limit it is exact,
// and dividing by 256 is exact too. Larger products take the BigInt path.
export function fxMul(a: number, b: number): number {
  const x = a | 0;
  const y = b | 0;
  const product = x * y;
  if (Math.abs(product) <= Number.MAX_SAFE_INTEGER) {
    return clamp(Math.floor(product / FX_ONE));
  }
  const q = (BigInt(x) * BigInt(y)) >> BigInt(FX_BITS);
  if (q > FX_MAX_BIG) return FX_MAX;
  if (q < FX_MIN_BIG) return FX_MIN;
  return Number(q);
}

// The double quotient can land one step off when the exact quotient is close to
// an integer. The remainder check, which is exact because |q * y| stays below
// 2^53, corrects it to the true floor.
export function fxDiv(a: number, b: number): number {
  const x = a | 0;
  const y = b | 0;
  if (y === 0) {
    if (x > 0) return FX_MAX;
    if (x < 0) return FX_MIN;
    return 0;
  }
  const n = x * FX_ONE;
  let q = Math.floor(n / y);
  const r = n - q * y;
  if (y > 0) {
    if (r < 0) q -= 1;
    else if (r >= y) q += 1;
  } else {
    if (r > 0) q -= 1;
    else if (r <= y) q += 1;
  }
  return clamp(q);
}
