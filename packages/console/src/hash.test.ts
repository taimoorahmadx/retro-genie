// Pins design.md "Seeded PRNG and hashing (R9, R10)": MurmurHash3 x86 32-bit.
// hashBytes(bytes, seed = 0) is the standard algorithm and returns a u32.
// hashWords(words, seed = 0) reads each word with ToUint32 and hashes its
// little-endian bytes, without allocating.
//
// Known-answer vectors (R10.4). The first group comes from published sources:
// - The empty-input vectors (seed 0 -> 0x00000000, seed 1 -> 0x514e28b7,
//   seed 0xffffffff -> 0x81f16f39) are the ones in Austin Appleby's smhasher
//   test notes and in the Stack Overflow answer "MurmurHash3 test vectors".
// - The seed 0x9747b28c vectors ("a", "aa", "aaa", "aaaa", "abc", "abcd",
//   "Hello, world!", the pangram, and the Greek-letter string) are from the
//   same widely copied list, which is also used by the test suites of the
//   Apache Commons Codec and Guava MurmurHash3 x86_32 ports:
//   https://stackoverflow.com/questions/14747343/murmurhash3-test-vectors
//   https://github.com/aappleby/smhasher/blob/master/src/MurmurHash3.cpp
// - "test" and "Hello, world!" with seed 0 are from the same list.
// The second group (empty input with the seed above, tail lengths 5 to 8 and
// 12, raw high bytes, and the word-list vectors) was computed once with a
// throwaway reference outside src, after that reference reproduced every
// published vector above. They are frozen here.
// Spec: console-runtime, task 4.3. Requirements 10.1, 10.4.
import { afterEach, describe, expect, it, vi } from "vitest";
import { hashBytes, hashWords } from "./hash";

const SEED = 0x9747b28c;
const encoder = new TextEncoder();

function utf8(text: string): Uint8Array {
  return encoder.encode(text);
}

function isU32(x: number): boolean {
  return Number.isInteger(x) && x >= 0 && x <= 0xffffffff;
}

interface TextVector {
  readonly text: string;
  readonly seed: number;
  readonly hash: number;
}

// Published vectors.
const PUBLISHED: readonly TextVector[] = [
  { text: "", seed: 0, hash: 0x00000000 },
  { text: "", seed: 1, hash: 0x514e28b7 },
  { text: "", seed: 0xffffffff, hash: 0x81f16f39 },
  { text: "a", seed: SEED, hash: 0x7fa09ea6 },
  { text: "aa", seed: SEED, hash: 0x5d211726 },
  { text: "aaa", seed: SEED, hash: 0x283e0130 },
  { text: "aaaa", seed: SEED, hash: 0x5a97808a },
  { text: "abc", seed: SEED, hash: 0xc84a62dd },
  { text: "abcd", seed: SEED, hash: 0xf0478627 },
  { text: "abc", seed: 0, hash: 0xb3dd93fa },
  { text: "test", seed: 0, hash: 0xba6bd213 },
  { text: "Hello, world!", seed: 0, hash: 0xc0363e43 },
  { text: "Hello, world!", seed: SEED, hash: 0x24884cba },
  { text: "The quick brown fox jumps over the lazy dog", seed: 0, hash: 0x2e4ff723 },
  { text: "The quick brown fox jumps over the lazy dog", seed: SEED, hash: 0x2fa826cd },
  // Multi-byte UTF-8: 16 bytes, so four full blocks and no tail.
  { text: "ππππππππ", seed: SEED, hash: 0xd58063c1 },
];

// Frozen from the verified reference: every tail length (1 to 3 leftover bytes)
// after at least one full block.
const FROZEN: readonly TextVector[] = [
  { text: "", seed: SEED, hash: 0xebb6c228 },
  { text: "aaaa", seed: 0, hash: 0x7eeed987 },
  { text: "abcde", seed: 0, hash: 0xe89b9af6 },
  { text: "abcde", seed: SEED, hash: 0xe915b832 },
  { text: "abcdef", seed: 0, hash: 0x6181c085 },
  { text: "abcdef", seed: SEED, hash: 0x53f930c5 },
  { text: "abcdefg", seed: 0, hash: 0x883c9b06 },
  { text: "abcdefg", seed: SEED, hash: 0xbf71efb0 },
  { text: "abcdefgh", seed: 0, hash: 0x49ddccc4 },
  { text: "abcdefgh", seed: SEED, hash: 0xcf0266e4 },
  { text: "abcdefghijkl", seed: 0, hash: 0xa36f3d27 },
  { text: "abcdefghijkl", seed: SEED, hash: 0x0ca38ed3 },
];

describe("hashBytes known-answer vectors (R10.4)", () => {
  for (const v of PUBLISHED) {
    it(`matches the published vector for ${JSON.stringify(v.text)} with seed 0x${v.seed.toString(16)}`, () => {
      expect(hashBytes(utf8(v.text), v.seed)).toBe(v.hash);
    });
  }

  for (const v of FROZEN) {
    it(`matches the frozen vector for ${JSON.stringify(v.text)} with seed 0x${v.seed.toString(16)}`, () => {
      expect(hashBytes(utf8(v.text), v.seed)).toBe(v.hash);
    });
  }

  it("hashes the empty input to 0 with the default seed", () => {
    expect(hashBytes(new Uint8Array(0))).toBe(0);
  });

  it("hashes the empty input with a non-zero seed to the published values", () => {
    expect(hashBytes(new Uint8Array(0), 1)).toBe(0x514e28b7);
    expect(hashBytes(new Uint8Array(0), 0xffffffff)).toBe(0x81f16f39);
  });

  it("matches the frozen vectors for raw byte values at and above 0x80", () => {
    expect(hashBytes(new Uint8Array([0x21, 0x43, 0x65, 0x87]))).toBe(0xf55b516b);
    expect(hashBytes(new Uint8Array([0x21, 0x43, 0x65]))).toBe(0x7e4a8634);
    expect(hashBytes(new Uint8Array([0xff, 0xff, 0xff, 0xff]))).toBe(0x76293b50);
    expect(hashBytes(new Uint8Array([0, 0, 0, 0]))).toBe(0x2362f9de);
  });
});

describe("hashBytes behavior (R10.1)", () => {
  it("uses seed 0 when no seed is given", () => {
    for (const v of PUBLISHED.filter((p) => p.seed === 0)) {
      expect(hashBytes(utf8(v.text))).toBe(v.hash);
    }
  });

  it("returns a u32 for every vector, including hashes with the top bit set", () => {
    for (const v of [...PUBLISHED, ...FROZEN]) {
      expect(isU32(hashBytes(utf8(v.text), v.seed))).toBe(true);
    }
    // 0xc0363e43 and 0xf0478627 have bit 31 set. A signed result would be negative.
    expect(hashBytes(utf8("Hello, world!"))).toBeGreaterThan(0x7fffffff);
  });

  it("gives the same hash on repeated calls", () => {
    const bytes = utf8("abcdefghijkl");
    expect(hashBytes(bytes, SEED)).toBe(hashBytes(bytes, SEED));
    expect(hashBytes(bytes)).toBe(hashBytes(bytes));
  });

  it("gives different hashes for different seeds on the same input", () => {
    const bytes = utf8("abcd");
    expect(hashBytes(bytes, 0)).not.toBe(hashBytes(bytes, SEED));
    expect(hashBytes(new Uint8Array(0), 0)).not.toBe(hashBytes(new Uint8Array(0), 1));
  });

  it("treats the seed as an unsigned 32-bit value", () => {
    const bytes = utf8("abc");
    expect(hashBytes(bytes, -1)).toBe(hashBytes(bytes, 0xffffffff));
    expect(hashBytes(bytes, 4_294_967_296 + 7)).toBe(hashBytes(bytes, 7));
  });

  it("hashes only the bytes the view covers, not the whole buffer", () => {
    const buffer = new Uint8Array([9, 9, 0x61, 0x62, 0x63, 0x64, 9, 9]);
    const view = buffer.subarray(2, 6);
    expect(hashBytes(view, SEED)).toBe(0xf0478627);
    expect(hashBytes(view)).toBe(hashBytes(utf8("abcd")));
  });

  it("does not modify the input bytes", () => {
    const bytes = utf8("The quick brown fox");
    const copy = Uint8Array.from(bytes);
    hashBytes(bytes, SEED);
    expect(bytes).toEqual(copy);
  });

  it("changes when one byte changes", () => {
    const a = utf8("abcdefgh");
    const b = utf8("abcdefgi");
    expect(hashBytes(a)).not.toBe(hashBytes(b));
  });

  it("depends on length, not only on content: trailing zero bytes change the hash", () => {
    expect(hashBytes(new Uint8Array([0]))).not.toBe(hashBytes(new Uint8Array([0, 0])));
    expect(hashBytes(new Uint8Array([0, 0, 0, 0]))).not.toBe(
      hashBytes(new Uint8Array([0, 0, 0, 0, 0])),
    );
  });
});

describe("hashWords known-answer vectors (R10.1, R10.4)", () => {
  it("hashes the empty list like the empty byte input", () => {
    expect(hashWords([])).toBe(0);
    expect(hashWords([], 1)).toBe(0x514e28b7);
    expect(hashWords([], 0xffffffff)).toBe(0x81f16f39);
  });

  it("hashes one word as its 4 little-endian bytes", () => {
    // 0xdeadbeef is the bytes ef be ad de.
    expect(hashWords([0xdeadbeef])).toBe(0xc193d15c);
    expect(hashWords([0xdeadbeef], SEED)).toBe(0xed256a3c);
    // 0x64636261 is the bytes 61 62 63 64, which is "abcd".
    expect(hashWords([0x64636261], SEED)).toBe(0xf0478627);
    expect(hashWords([0x61616161], SEED)).toBe(0x5a97808a);
  });

  it("hashes several words as the concatenation of their little-endian bytes", () => {
    expect(hashWords([1, 2, 3])).toBe(0xe9d78ad6);
    expect(hashWords([0xffffffff, 0xffffffff])).toBe(0x627564e8);
    expect(hashWords([0, 1, 0x7fffffff, 0x80000000, 0xffffffff])).toBe(0x2048c1e1);
    expect(hashWords([0, 1, 0x7fffffff, 0x80000000, 0xffffffff], SEED)).toBe(0xf5e70084);
    // "abcdefgh" as two words: 61 62 63 64 and 65 66 67 68.
    expect(hashWords([0x64636261, 0x68676665])).toBe(0x49ddccc4);
    expect(hashWords([0x64636261, 0x68676665], SEED)).toBe(0xcf0266e4);
  });

  it("equals hashBytes of the little-endian bytes for hand-made lists", () => {
    const cases: ReadonlyArray<readonly [readonly number[], readonly number[]]> = [
      [[], []],
      [[0x04030201], [1, 2, 3, 4]],
      [
        [0x04030201, 0x08070605],
        [1, 2, 3, 4, 5, 6, 7, 8],
      ],
      [[0x80000000], [0, 0, 0, 0x80]],
    ];
    for (const [words, bytes] of cases) {
      expect(hashWords(words)).toBe(hashBytes(Uint8Array.from(bytes)));
      expect(hashWords(words, SEED)).toBe(hashBytes(Uint8Array.from(bytes), SEED));
    }
  });
});

describe("hashWords behavior (R10.1, R10.3)", () => {
  it("uses seed 0 when no seed is given", () => {
    expect(hashWords([1, 2, 3])).toBe(hashWords([1, 2, 3], 0));
  });

  it("returns a u32, including hashes with the top bit set", () => {
    expect(isU32(hashWords([0xdeadbeef]))).toBe(true);
    expect(isU32(hashWords([0xdeadbeef], SEED))).toBe(true);
    expect(hashWords([0xdeadbeef], SEED)).toBeGreaterThan(0x7fffffff);
  });

  it("gives the same hash on repeated calls and different hashes for different seeds", () => {
    expect(hashWords([5, 6, 7], SEED)).toBe(hashWords([5, 6, 7], SEED));
    expect(hashWords([5, 6, 7], 0)).not.toBe(hashWords([5, 6, 7], SEED));
  });

  it("reads each word with ToUint32", () => {
    expect(hashWords([-1])).toBe(hashWords([0xffffffff]));
    expect(hashWords([-2147483648])).toBe(hashWords([0x80000000]));
    expect(hashWords([4_294_967_296 + 5])).toBe(hashWords([5]));
    expect(hashWords([1.9])).toBe(hashWords([1]));
    expect(hashWords([0xdeadbeef | 0, 7])).toBe(hashWords([0xdeadbeef, 7]));
  });

  it("accepts typed arrays and reads only the words the view covers", () => {
    expect(hashWords(Uint32Array.of(1, 2, 3))).toBe(0xe9d78ad6);
    expect(hashWords(Int32Array.of(-1, -1))).toBe(0x627564e8);
    const view = Uint32Array.of(9, 1, 2, 3, 9).subarray(1, 4);
    expect(hashWords(view)).toBe(0xe9d78ad6);
  });

  it("does not modify the input words", () => {
    const words = [1, 2, 3, 0xdeadbeef];
    hashWords(words, SEED);
    expect(words).toEqual([1, 2, 3, 0xdeadbeef]);
  });

  it("changes when one word changes", () => {
    const base = [10, 20, 30, 40];
    for (let i = 0; i < base.length; i++) {
      const changed = [...base];
      changed[i] = (changed[i] ?? 0) + 1;
      expect(hashWords(changed)).not.toBe(hashWords(base));
    }
    expect(hashWords([0])).not.toBe(hashWords([1]));
    expect(hashWords([0])).not.toBe(hashWords([0x80000000]));
  });

  it("depends on length: trailing zero words change the hash", () => {
    expect(hashWords([0])).not.toBe(hashWords([0, 0]));
    expect(hashWords([])).not.toBe(hashWords([0]));
  });
});

describe("hashWords does not allocate (task 4.3)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not iterate the list or build a byte buffer", () => {
    const words = [1, 2, 3, 0xdeadbeef, 5, 6, 7];
    const expected = hashWords(words, SEED);

    // for...of, spread, and Array.from(words) would all call this.
    Object.defineProperty(words, Symbol.iterator, {
      value: () => {
        throw new Error("hashWords must index the list, not iterate it");
      },
    });

    // A scratch Uint8Array, Uint32Array, ArrayBuffer, or DataView for the bytes
    // would also be an allocation. Make constructing any of them throw.
    const banned = () => {
      throw new Error("hashWords must not allocate a buffer");
    };
    vi.stubGlobal("Uint8Array", banned);
    vi.stubGlobal("Uint32Array", banned);
    vi.stubGlobal("ArrayBuffer", banned);
    vi.stubGlobal("DataView", banned);

    expect(hashWords(words, SEED)).toBe(expected);
  });
});
