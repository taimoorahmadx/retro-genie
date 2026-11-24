// encodeCartridge: the six ordered steps of design C5. Takes untrusted input, returns the first
// failure, and never throws. The input is never written to.
// Spec: cartridge-format, task 1.3. Requirements 2.1, 2.2, 2.3, 2.4, 2.5.
import { SCHEMA_LIMITS, validateRecipe } from "@retrogenie/schema";
import { canonicalize } from "./canonicalize";
import { cartridgeId, isPlainObject, readLineage } from "./cartridge-id";
import { buildEnvelope } from "./envelope";
import { readGenieMeta } from "./genie-meta";
import { cartridgeSizeFns } from "./size-fns";
import type { Cartridge, EncodedCartridge, EncodeError, Result } from "./types";

// Schema size errors mean the recipe is too big, not malformed.
const SIZE_CODES: ReadonlySet<string> = new Set([
  "decompressed_too_large",
  "encoded_too_large",
  "size_function_failed",
]);
const CARTRIDGE_KEYS: ReadonlySet<string> = new Set(["recipe", "lineage", "genie"]);

function fail(code: EncodeError["code"]): Result<never, EncodeError> {
  return { ok: false, error: { code } };
}

// Step 1: a plain object with only the keys recipe, lineage and genie, and a lineage that reads cleanly.
// Reads only own data properties, so a getter or a symbol key fails the check.
function hasCartridgeShape(input: unknown): input is Record<string, unknown> {
  if (!isPlainObject(input)) {
    return false;
  }
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== "string" || !CARTRIDGE_KEYS.has(key)) {
      return false;
    }
  }
  const recipe = Object.getOwnPropertyDescriptor(input, "recipe");
  if (recipe === undefined || !("value" in recipe)) {
    return false;
  }
  const lineage = Object.getOwnPropertyDescriptor(input, "lineage");
  if (lineage === undefined) {
    return true;
  }
  return "value" in lineage && readLineage(lineage.value) !== null;
}

export function encodeCartridge(input: unknown): Result<EncodedCartridge, EncodeError> {
  try {
    if (!hasCartridgeShape(input)) {
      return fail("invalid");
    }
    // Step 2. After this the value is acyclic, shallow enough, and JSON-like, which the validator needs.
    // The genie meta is optional and never a reason to refuse a cartridge: a bad one is left out
    // (the genie re-validates the form anyway), so only a good one reaches the bytes.
    const genie = Object.hasOwn(input, "genie") ? readGenieMeta(input.genie) : null;
    const body: Record<string, unknown> = { recipe: input.recipe };
    if (Object.hasOwn(input, "lineage")) body.lineage = input.lineage;
    if (genie !== null) body.genie = genie;
    const canonical = canonicalize(body);
    if (!canonical.ok) {
      return fail("not_canonical_value");
    }
    // Step 3. Checked before any deflate, so an oversize value costs no compression.
    if (canonical.value.length > SCHEMA_LIMITS.cartridgeDecompressedMax) {
      return fail("too_large");
    }
    // Step 4.
    const checked = validateRecipe(input.recipe, {
      catalog: [],
      limits: SCHEMA_LIMITS,
      sizeFns: cartridgeSizeFns,
    });
    if (!checked.ok) {
      const onlySize = checked.error.every((error) => SIZE_CODES.has(error.code));
      return fail(onlySize ? "too_large" : "invalid");
    }
    // Step 5. Raw deflate of the canonical bytes of the whole cartridge.
    const bytes = buildEnvelope(canonical.value);
    if (bytes.length > SCHEMA_LIMITS.cartridgeCompressedMax) {
      return fail("too_large");
    }
    // Step 6.
    const id = cartridgeId(body as unknown as Cartridge);
    if (!id.ok) {
      return fail("not_canonical_value");
    }
    return { ok: true, value: { bytes, id: id.value } };
  } catch {
    return fail("invalid");
  }
}
