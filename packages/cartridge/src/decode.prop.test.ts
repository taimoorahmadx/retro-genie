// Feature: cartridge-format, Property CF-P2
// For any input from the nine families below, decodeCartridge returns without throwing and leaves
// the input unchanged. An ok result holds a recipe that passes validateRecipe with the decode
// context and a 22-character id. An error has one code of the closed set, and `errors` exactly
// when the code is `invalid`. A bomb above the decompressed cap and the over-long inputs give
// too_large.
// Spec: cartridge-format, task 1.6. Requirements 3.1, 3.3, 3.7.
import { readFileSync } from "node:fs";
import { SCHEMA_LIMITS, validateRecipe } from "@retrogenie/schema";
import fc from "fast-check";
import { deflateSync } from "fflate";
import { describe, expect, it } from "vitest";
import { toShareText } from "./base64url";
import { decodeCartridge } from "./decode";
import { encodeCartridge } from "./encode";
import { cartridgeSizeFns } from "./size-fns";
import { arbCartridge } from "./test-helpers/arb-cartridge";
import {
  DEFLATE_LEVEL,
  type DecodeErrorCode,
  FORMAT_VERSION,
  HEADER_BYTES,
  MAGIC,
  SHARE_TEXT_MAX_CHARS,
} from "./types";

const RUNS = { numRuns: 400 } as const;
const CLOSED_SET: readonly DecodeErrorCode[] = [
  "too_large",
  "bad_encoding",
  "not_a_cartridge",
  "newer_version",
  "bad_data",
  "invalid",
];
const COMPRESSED_MAX = SCHEMA_LIMITS.cartridgeCompressedMax;
const DECOMPRESSED_MAX = SCHEMA_LIMITS.cartridgeDecompressedMax;
const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const TEMPLATE_NAMES = [
  "cat-pizza-race",
  "crypt-crawler",
  "falling-pumpkins",
  "haunted-forest-runner",
] as const;

// The same context decodeCartridge uses internally: no catalog, real limits, the real
// decompressed size function, and no compressed size check (R3.4).
const DECODE_CTX = {
  catalog: [],
  limits: SCHEMA_LIMITS,
  sizeFns: { decompressed: cartridgeSizeFns.decompressed, encoded: () => 0 },
};

// Pool of real envelopes, built once: the four seed recipes and six generated cartridges.
function buildPool(): readonly Uint8Array[] {
  const cartridges: unknown[] = TEMPLATE_NAMES.map((name) => {
    const url = new URL(`../../../templates/${name}.json`, import.meta.url);
    return { recipe: JSON.parse(readFileSync(url, "utf8")) as unknown };
  });
  cartridges.push(...fc.sample(arbCartridge, 6));
  return cartridges.map((cartridge) => {
    const encoded = encodeCartridge(cartridge);
    if (!encoded.ok) {
      throw new Error(`pool cartridge failed to encode: ${encoded.error.code}`);
    }
    return encoded.value.bytes;
  });
}

const POOL = buildPool();

interface Sample {
  readonly input: string | Uint8Array;
  // Set only for families whose result code is fixed by the design.
  readonly expected?: DecodeErrorCode;
}

function pick(index: number): Uint8Array {
  return POOL[index % POOL.length] ?? new Uint8Array(0);
}

function concat(...parts: readonly ArrayLike<number>[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

// A byte family shows up both as raw bytes and as Share_Text.
function asInput(bytes: Uint8Array, asText: boolean): string | Uint8Array {
  return asText ? toShareText(bytes) : bytes;
}

const arbAsText = fc.boolean();
const arbBytes = fc.uint8Array({ maxLength: 2_000 });
const arbByte = fc.integer({ min: 0, max: 255 });

// 1. Arbitrary strings.
const arbStrings: fc.Arbitrary<Sample> = fc
  .oneof(fc.string(), fc.string({ unit: "binary" }))
  .map((input) => ({ input }));

// 2. base64url strings, plain and with one bad character inserted. A bad character is rejected by
// the alphabet guard, which runs before anything reads the bytes.
const arbBase64url = fc.stringMatching(/^[A-Za-z0-9_-]{0,200}$/);
const arbBase64urlFamily: fc.Arbitrary<Sample> = fc.oneof(
  arbBase64url.map((input) => ({ input })),
  fc
    .tuple(
      arbBase64url,
      fc.nat(),
      fc.constantFrom("=", "+", "/", " ", "\n", "!", "\u00e9", "\u0000", "\ud800"),
    )
    .map(([text, position, bad]) => {
      const at = position % (text.length + 1);
      return {
        input: text.slice(0, at) + bad + text.slice(at),
        expected: "bad_encoding" as const,
      };
    }),
);

// 3. Arbitrary bytes.
const arbRawBytes: fc.Arbitrary<Sample> = fc
  .tuple(arbBytes, arbAsText)
  .map(([bytes, asText]) => ({ input: asInput(bytes, asText) }));

// 4. The magic and the current version with random bytes, and the same with random version and
// flags bytes.
const arbPrefixed: fc.Arbitrary<Sample> = fc
  .tuple(arbBytes, arbByte, arbByte, fc.boolean(), arbAsText)
  .map(([rest, version, flags, randomHeader, asText]) => {
    const header = randomHeader ? [...MAGIC, version, flags] : [...MAGIC, FORMAT_VERSION, 0];
    return { input: asInput(concat(header, rest), asText) };
  });

// 5. A real envelope with one byte changed.
const arbFlipped: fc.Arbitrary<Sample> = fc
  .tuple(fc.nat(), fc.nat(), fc.integer({ min: 1, max: 255 }), arbAsText)
  .map(([which, position, mask, asText]) => {
    const bytes = Uint8Array.from(pick(which));
    const at = position % bytes.length;
    bytes[at] = (bytes[at] ?? 0) ^ mask;
    return { input: asInput(bytes, asText) };
  });

// 6. A real envelope cut short, at any length from 0 to one byte less than whole.
const arbTruncated: fc.Arbitrary<Sample> = fc
  .tuple(fc.nat(), fc.nat(), arbAsText)
  .map(([which, length, asText]) => {
    const bytes = pick(which);
    return { input: asInput(bytes.subarray(0, length % bytes.length), asText) };
  });

// 7. A real envelope followed by extra bytes.
const arbTrailing: fc.Arbitrary<Sample> = fc
  .tuple(fc.nat(), fc.uint8Array({ maxLength: 64 }), arbAsText)
  .map(([which, tail, asText]) => ({ input: asInput(concat(pick(which), tail), asText) }));

// 8. A bomb: a valid header and a deflate stream of n zero bytes. The boundary sizes are drawn
// often, because only about one run in eight lands at or below the cap by chance.
const arbBomb: fc.Arbitrary<Sample> = fc
  .tuple(
    fc.oneof(
      fc.integer({ min: 1, max: 4_000_000 }),
      fc.constantFrom(
        1,
        DECOMPRESSED_MAX - 1,
        DECOMPRESSED_MAX,
        DECOMPRESSED_MAX + 1,
        DECOMPRESSED_MAX + 2,
      ),
    ),
    arbAsText,
  )
  .map(([n, asText]) => {
    const payload = deflateSync(new Uint8Array(n), { level: DEFLATE_LEVEL });
    const bytes = concat([...MAGIC, FORMAT_VERSION, 0], payload);
    return n > DECOMPRESSED_MAX
      ? { input: asInput(bytes, asText), expected: "too_large" as const }
      : { input: asInput(bytes, asText) };
  });

// 9. Over-long input: bytes past the compressed cap and a string past the Share_Text limit.
const arbOverLong: fc.Arbitrary<Sample> = fc.oneof(
  fc.tuple(fc.integer({ min: 0, max: 1_000 }), arbByte).map(([extra, fill]) => ({
    input: new Uint8Array(COMPRESSED_MAX + 1 + extra).fill(fill),
    expected: "too_large" as const,
  })),
  fc
    .tuple(fc.integer({ min: 0, max: 1_000 }), fc.constantFrom("A", "=", "!", "\u00e9", "_"))
    .map(([extra, unit]) => ({
      input: unit.repeat(SHARE_TEXT_MAX_CHARS + 1 + extra),
      expected: "too_large" as const,
    })),
);

const arbDecodeInput: fc.Arbitrary<Sample> = fc.oneof(
  arbStrings,
  arbBase64urlFamily,
  arbRawBytes,
  arbPrefixed,
  arbFlipped,
  arbTruncated,
  arbTrailing,
  arbBomb,
  arbOverLong,
);

function snapshot(input: string | Uint8Array): string | number[] {
  return typeof input === "string" ? input : Array.from(input);
}

describe("CF-P2 decode is total and its output is trustworthy", () => {
  it("CF-P2: the pool of real envelopes holds the four seeds and six generated cartridges", () => {
    expect(POOL.length).toBe(TEMPLATE_NAMES.length + 6);
    for (const bytes of POOL) {
      expect(bytes.length).toBeGreaterThan(HEADER_BYTES);
      expect(decodeCartridge(bytes).ok).toBe(true);
    }
  });

  it("CF-P2: decodeCartridge never throws, never changes its input, and returns a trustworthy result", () => {
    fc.assert(
      fc.property(arbDecodeInput, ({ input, expected }) => {
        const before = snapshot(input);
        const result = decodeCartridge(input);
        expect(snapshot(input)).toEqual(before);

        if (result.ok) {
          expect(expected).toBeUndefined();
          const checked = validateRecipe(result.value.cartridge.recipe, DECODE_CTX);
          expect(checked.ok).toBe(true);
          expect(result.value.id).toMatch(ID_PATTERN);
          return;
        }
        expect(CLOSED_SET).toContain(result.error.code);
        expect(result.error.errors !== undefined).toBe(result.error.code === "invalid");
        if (expected !== undefined) {
          expect(result.error.code).toBe(expected);
        }
      }),
      RUNS,
    );
  });
});
