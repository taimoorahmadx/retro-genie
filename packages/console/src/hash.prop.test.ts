// CR-P18: word hash equals byte hash, and a single-word change changes it.
// design.md, Correctness Properties, "Property 18: Word hash equals byte hash" (ID CR-P18):
// for any word list, hashWords equals hashBytes of its little-endian bytes and is a
// u32; changing any single word to a different value changes the hash. The design
// ("Seeded PRNG and hashing (R9, R10)") explains why: for a fixed length, each
// MurmurHash3 block step is a bijection of the running hash.
// Spec: console-runtime, task 4.4. Requirements 10.1, 10.2, 10.3.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { hashBytes, hashWords } from "./hash";
import { arbU32 } from "./testing";

const NUM_RUNS = 1_000;

// Uniform u32 sampling rarely hits the sign and wrap boundaries, so mix them in.
const U32_EDGES = [0, 1, 0x7fffffff, 0x80000000, 0xfffffffe, 0xffffffff];
const arbWord = fc.oneof(
  { weight: 1, arbitrary: fc.constantFrom(...U32_EDGES) },
  { weight: 4, arbitrary: arbU32 },
);
const arbSeed = arbWord;
const arbWords = fc.array(arbWord, { maxLength: 64 });

function isU32(x: number): boolean {
  return Number.isInteger(x) && x >= 0 && x <= 0xffffffff;
}

// Reference encoding written independently of hash.ts: word i becomes bytes
// 4i..4i+3, lowest byte first.
function littleEndianBytes(words: readonly number[]): Uint8Array {
  const bytes = new Uint8Array(words.length * 4);
  for (let i = 0; i < words.length; i++) {
    const w = (words[i] ?? 0) >>> 0;
    bytes[i * 4] = w & 0xff;
    bytes[i * 4 + 1] = (w >>> 8) & 0xff;
    bytes[i * 4 + 2] = (w >>> 16) & 0xff;
    bytes[i * 4 + 3] = (w >>> 24) & 0xff;
  }
  return bytes;
}

describe("CR-P18: word hash equals byte hash, and a single-word change changes it", () => {
  it("CR-P18: hashWords(w, seed) equals hashBytes of w's little-endian bytes and is a u32 (R10.1, R10.2)", () => {
    fc.assert(
      fc.property(arbWords, arbSeed, (words, seed) => {
        const fromWords = hashWords(words, seed);
        const fromBytes = hashBytes(littleEndianBytes(words), seed);
        expect(fromWords).toBe(fromBytes);
        expect(isU32(fromWords)).toBe(true);
        // Same input and seed always give the same hash (R10.1).
        expect(hashWords(words, seed)).toBe(fromWords);
        // A typed array of the same words hashes the same.
        expect(hashWords(Uint32Array.from(words), seed)).toBe(fromWords);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P18: with the default seed, hashWords(w) equals hashBytes of w's little-endian bytes (R10.2)", () => {
    fc.assert(
      fc.property(arbWords, (words) => {
        const h = hashWords(words);
        expect(h).toBe(hashBytes(littleEndianBytes(words)));
        expect(isU32(h)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("CR-P18: changing one word to a different u32 value changes hashWords (R10.3)", () => {
    const arbCase = fc.array(arbWord, { minLength: 1, maxLength: 64 }).chain((words) =>
      fc.record({
        words: fc.constant(words),
        index: fc.integer({ min: 0, max: words.length - 1 }),
        value: arbWord,
        seed: arbSeed,
      }),
    );

    fc.assert(
      fc.property(arbCase, ({ words, index, value, seed }) => {
        fc.pre(value >>> 0 !== (words[index] ?? 0) >>> 0);
        const changed = [...words];
        changed[index] = value;
        expect(hashWords(changed, seed)).not.toBe(hashWords(words, seed));
        expect(hashWords(changed)).not.toBe(hashWords(words));
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
