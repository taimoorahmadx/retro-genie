// Seeded PRNG: mulberry32 with one 32-bit state. Spec: console-runtime, task 4.1
// (design "Seeded PRNG and hashing"). Only Math.imul, shifts, and xor are used,
// so every engine gives the same bits. Math.random and wall-clock time are never used.

const MAX_INT_BOUND = 65536;
const TWO_POW_32 = 4294967296;

// Returns [u32 value, next seed]. The seed is kept as the caller's game state.
export function rngNext(seed: number): readonly [number, number] {
  const s = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return [(t ^ (t >>> 14)) >>> 0, s >>> 0];
}

// Returns [integer in 0..n'-1, next seed], where n' = n clamped to 1..65536.
// The product v * n' stays below 2^48, so the division is exact.
export function rngInt(seed: number, n: number): readonly [number, number] {
  let bound = n | 0;
  if (bound < 1) bound = 1;
  if (bound > MAX_INT_BOUND) bound = MAX_INT_BOUND;
  const [v, next] = rngNext(seed);
  return [Math.floor((v * bound) / TWO_POW_32), next];
}
