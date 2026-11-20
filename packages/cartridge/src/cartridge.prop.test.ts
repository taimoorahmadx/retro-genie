// Feature: cartridge-format, Property CF-P1
// For any valid cartridge c, any key permutation c', and any byte array b: encoding is ok and
// independent of key order; decoding the bytes or their Share_Text gives c back with the same id;
// the size functions equal the real lengths; the Share_Text codec round-trips and stays in the
// base64url alphabet; a changed title character or a raised generation changes the id.
// Spec: cartridge-format, task 1.5. Requirements 1.5, 2.1, 2.6, 2.7, 2.10, 2.12.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fromShareText, toShareText } from "./base64url";
import { canonicalize } from "./canonicalize";
import { cartridgeId } from "./cartridge-id";
import { decodeCartridge } from "./decode";
import { encodeCartridge } from "./encode";
import { cartridgeSizeFns } from "./size-fns";
import { arbCartridge, reorderKeys } from "./test-helpers/arb-cartridge";

const RUNS = { numRuns: 100 } as const;

describe("CF-P1 round trip, determinism, and ids", () => {
  it("CF-P1: encode is deterministic under key order, decode returns the cartridge, sizes and ids hold", () => {
    fc.assert(
      fc.property(
        arbCartridge,
        fc.integer({ min: 0, max: 0x7fffffff }),
        fc.uint8Array({ maxLength: 512 }),
        (cartridge, seed, bytes) => {
          // 1. Encoding is ok, and a key permutation gives the same bytes and id.
          const encoded = encodeCartridge(cartridge);
          expect(encoded.ok).toBe(true);
          if (!encoded.ok) {
            return;
          }
          const permuted = encodeCartridge(reorderKeys(cartridge, seed));
          expect(permuted.ok).toBe(true);
          if (!permuted.ok) {
            return;
          }
          expect(Array.from(permuted.value.bytes)).toEqual(Array.from(encoded.value.bytes));
          expect(permuted.value.id).toBe(encoded.value.id);

          // 2. Decoding the bytes and their Share_Text both give the cartridge and the same id.
          const text = toShareText(encoded.value.bytes);
          for (const input of [encoded.value.bytes, text]) {
            const decoded = decodeCartridge(input);
            expect(decoded.ok).toBe(true);
            if (!decoded.ok) {
              return;
            }
            expect(decoded.value.cartridge).toEqual(cartridge);
            expect(decoded.value.id).toBe(encoded.value.id);
          }

          // 3. The size functions equal the real lengths for { recipe }.
          const bare = encodeCartridge({ recipe: cartridge.recipe });
          expect(bare.ok).toBe(true);
          const canonical = canonicalize({ recipe: cartridge.recipe });
          expect(canonical.ok).toBe(true);
          if (!bare.ok || !canonical.ok) {
            return;
          }
          expect(cartridgeSizeFns.encoded(cartridge.recipe)).toBe(bare.value.bytes.length);
          expect(cartridgeSizeFns.decompressed(cartridge.recipe)).toBe(canonical.value.length);

          // 4. The Share_Text codec round-trips any bytes and stays in the alphabet.
          const arbitraryText = toShareText(bytes);
          expect(arbitraryText).toMatch(/^[A-Za-z0-9_-]*$/);
          const back = fromShareText(arbitraryText);
          expect(back.ok).toBe(true);
          if (back.ok) {
            expect(Array.from(back.value)).toEqual(Array.from(bytes));
          }

          // 5. One changed title character changes the id.
          const title = cartridge.recipe.title;
          const at = seed % title.length;
          const replacement = title[at] === "#" ? "$" : "#";
          const retitled = {
            ...cartridge,
            recipe: {
              ...cartridge.recipe,
              title: title.slice(0, at) + replacement + title.slice(at + 1),
            },
          };
          const retitledId = cartridgeId(retitled);
          expect(retitledId.ok).toBe(true);
          if (retitledId.ok) {
            expect(retitledId.value).not.toBe(encoded.value.id);
          }

          // 5b. A raised generation changes the id. A generation at the safe-integer ceiling
          // cannot be raised and stay a safe integer, so it is skipped.
          const lineage = cartridge.lineage;
          if (lineage !== undefined && lineage.generation < Number.MAX_SAFE_INTEGER) {
            const raised = cartridgeId({
              ...cartridge,
              lineage: { ...lineage, generation: lineage.generation + 1 },
            });
            expect(raised.ok).toBe(true);
            if (raised.ok) {
              expect(raised.value).not.toBe(encoded.value.id);
            }
          }
        },
      ),
      RUNS,
    );
  });
});
