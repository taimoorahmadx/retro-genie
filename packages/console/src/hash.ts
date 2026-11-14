// MurmurHash3 x86 32-bit. Spec: console-runtime, task 4.3 (design "Seeded PRNG and
// hashing"). Only Math.imul, shifts, and xor are used, so every engine gives the same
// bits. Inputs are read by index and never copied, so the hash does not allocate.

const C1 = 0xcc9e2d51;
const C2 = 0x1b873593;
const BLOCK_MIX = 0xe6546b64;

function rotl32(x: number, r: number): number {
  return (x << r) | (x >>> (32 - r));
}

// Mixes one 32-bit block (k) into the running hash (h). Used for full 4-byte blocks.
function mixBlock(h: number, k: number): number {
  let k1 = Math.imul(k, C1);
  k1 = rotl32(k1, 15);
  k1 = Math.imul(k1, C2);
  let h1 = h ^ k1;
  h1 = rotl32(h1, 13);
  return (Math.imul(h1, 5) + BLOCK_MIX) | 0;
}

// Final avalanche. Spreads the last bits of the length and content across the word.
function finalize(h: number, length: number): number {
  let h1 = h ^ length;
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b);
  h1 ^= h1 >>> 13;
  h1 = Math.imul(h1, 0xc2b2ae35);
  h1 ^= h1 >>> 16;
  return h1 >>> 0;
}

// Hashes the bytes the view covers (a subarray hashes only its own range). The seed
// is read as an unsigned 32-bit value, so -1 and 0xffffffff give the same hash.
export function hashBytes(bytes: Uint8Array, seed = 0): number {
  const length = bytes.length;
  const blockCount = length >>> 2;
  let h = seed >>> 0;

  for (let b = 0; b < blockCount; b++) {
    const i = b << 2;
    const k =
      (bytes[i] ?? 0) |
      ((bytes[i + 1] ?? 0) << 8) |
      ((bytes[i + 2] ?? 0) << 16) |
      ((bytes[i + 3] ?? 0) << 24);
    h = mixBlock(h, k);
  }

  // The tail (1 to 3 leftover bytes) is mixed into k1 without touching h first.
  const tailStart = blockCount << 2;
  const tailLength = length & 3;
  if (tailLength > 0) {
    let k1 = 0;
    if (tailLength === 3) k1 ^= (bytes[tailStart + 2] ?? 0) << 16;
    if (tailLength >= 2) k1 ^= (bytes[tailStart + 1] ?? 0) << 8;
    k1 ^= bytes[tailStart] ?? 0;
    k1 = Math.imul(k1, C1);
    k1 = rotl32(k1, 15);
    k1 = Math.imul(k1, C2);
    h ^= k1;
  }

  return finalize(h, length);
}

// Hashes each word as its 4 little-endian bytes, as if the words were a byte buffer.
// Each word is exactly one block, so the words are fed straight into the block mix.
// Each word is read with ToUint32 (`>>> 0`), so out-of-range numbers wrap.
export function hashWords(words: ArrayLike<number>, seed = 0): number {
  const count = words.length;
  let h = seed >>> 0;

  for (let i = 0; i < count; i++) {
    h = mixBlock(h, (words[i] ?? 0) >>> 0);
  }

  return finalize(h, count << 2);
}
