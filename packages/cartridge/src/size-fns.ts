// Size functions for validateRecipe (design C5, decisions 7 and 8). No memo: a failed measurement
// returns SIZE_UNKNOWN, which is a safe integer above every cap, so the validator reports a size
// error instead of a crash.
// Spec: cartridge-format, task 1.3. Requirement 2.7.
import { type Recipe, SCHEMA_LIMITS, type SizeFns } from "@retrogenie/schema";
import { canonicalize } from "./canonicalize";
import { buildEnvelope } from "./envelope";
import { SIZE_UNKNOWN } from "./types";

// Measured on the same wrapper that encodeCartridge uses, so the two sizes agree exactly.
function canonicalOf(recipe: Recipe): Uint8Array | null {
  try {
    const bytes = canonicalize({ recipe });
    return bytes.ok ? bytes.value : null;
  } catch {
    return null;
  }
}

export const cartridgeSizeFns: SizeFns = {
  decompressed(recipe: Recipe): number {
    const bytes = canonicalOf(recipe);
    return bytes === null ? SIZE_UNKNOWN : bytes.length;
  },
  encoded(recipe: Recipe): number {
    const bytes = canonicalOf(recipe);
    // An oversize value is refused before deflate, so the size check costs no compression.
    if (bytes === null || bytes.length > SCHEMA_LIMITS.cartridgeDecompressedMax) {
      return SIZE_UNKNOWN;
    }
    try {
      return buildEnvelope(bytes).length;
    } catch {
      return SIZE_UNKNOWN;
    }
  },
};
