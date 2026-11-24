// decodeCartridge: untrusted Share_Text or envelope bytes become a validated cartridge, or one error
// code from a closed set (design C6). The guards run in the table order, and the first failure wins.
// The body is in try/catch, so no input makes it throw.
// Spec: cartridge-format, task 1.4. Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 2.10.
import {
  type EditContext,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { fromShareText } from "./base64url";
import { cartridgeId, isPlainObject, readLineage } from "./cartridge-id";
import { readGenieMeta } from "./genie-meta";
import { inflateCapped } from "./inflate-capped";
import { cartridgeSizeFns } from "./size-fns";
import {
  type Cartridge,
  type CartridgeGenieMeta,
  type DecodedCartridge,
  type DecodeError,
  type DecodeErrorCode,
  FORMAT_VERSION,
  HEADER_BYTES,
  type Lineage,
  MAGIC,
  type Result,
  SHARE_TEXT_MAX_CHARS,
} from "./types";

const COMPRESSED_MAX = SCHEMA_LIMITS.cartridgeCompressedMax;
const DECOMPRESSED_MAX = SCHEMA_LIMITS.cartridgeDecompressedMax;
const CARTRIDGE_KEYS: ReadonlySet<string> = new Set(["recipe", "lineage", "genie"]);
const NEWER_CODES: ReadonlySet<string> = new Set(["newer_schema_version", "newer_engine_version"]);

// The version probe only reads the version fields, so the schema reports the version verdict
// without seeing the rest of the recipe. Compressed size is not checked on decode (R3.4): the stored
// cartridge was already checked when it was made, and a limit change must not hide it.
const DECODE_CTX: EditContext = {
  catalog: [],
  limits: SCHEMA_LIMITS,
  sizeFns: { decompressed: cartridgeSizeFns.decompressed, encoded: () => 0 },
};

function fail(code: Exclude<DecodeErrorCode, "invalid">): Result<never, DecodeError> {
  return { ok: false, error: { code } };
}

// Guard 6: only own data properties, and only the keys recipe and lineage.
interface CartridgeShape {
  readonly recipe: unknown;
  readonly lineage?: Lineage;
  readonly genie?: CartridgeGenieMeta;
}
function readCartridgeShape(value: unknown): CartridgeShape | null {
  if (!isPlainObject(value)) {
    return null;
  }
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string" || !CARTRIDGE_KEYS.has(key)) {
      return null;
    }
  }
  if (!Object.hasOwn(value, "recipe")) {
    return null;
  }
  // Invalid genie meta is dropped and the cartridge still loads: the meta only adds a badge and
  // follow-up edits, and the genie re-validates the form before it trusts it.
  const genie = Object.hasOwn(value, "genie") ? readGenieMeta(value.genie) : null;
  const extra = genie === null ? {} : { genie };
  if (!Object.hasOwn(value, "lineage")) {
    return { recipe: value.recipe, ...extra };
  }
  const lineage = readLineage(value.lineage);
  return lineage === null ? null : { recipe: value.recipe, lineage, ...extra };
}

// Guard 7. Only the first failing version is reported, so this reads only the two version fields.
function newerVersion(recipe: unknown): boolean {
  if (!isPlainObject(recipe)) {
    return false;
  }
  const probe: Record<string, number> = {};
  for (const key of ["schemaVersion", "engineVersion"]) {
    const descriptor = Object.getOwnPropertyDescriptor(recipe, key);
    if (descriptor !== undefined && "value" in descriptor && typeof descriptor.value === "number") {
      probe[key] = descriptor.value;
    }
  }
  const checked = validateRecipe(probe, DECODE_CTX);
  return !checked.ok && checked.error.some((error) => NEWER_CODES.has(error.code));
}

// Guards 0 to 5: from input to the decompressed JSON bytes.
function unwrap(input: unknown): Result<Uint8Array, DecodeError> {
  let bytes: Uint8Array;
  // Guards 0, 1, 2: the input type, its size, and the Share_Text alphabet.
  if (typeof input === "string") {
    if (input.length > SHARE_TEXT_MAX_CHARS) {
      return fail("too_large");
    }
    const decoded = fromShareText(input);
    if (!decoded.ok) {
      return fail("bad_encoding");
    }
    bytes = decoded.value;
  } else if (input instanceof Uint8Array) {
    if (input.length > COMPRESSED_MAX) {
      return fail("too_large");
    }
    bytes = input;
  } else {
    return fail("not_a_cartridge");
  }
  // Guard 3: the magic.
  if (bytes.length < MAGIC.length || MAGIC.some((byte, i) => bytes[i] !== byte)) {
    return fail("not_a_cartridge");
  }
  // Guards 4 and 4b: the header. Version 0 and a newer version come before the flags rule.
  if (bytes.length < HEADER_BYTES) {
    return fail("bad_data");
  }
  const version = bytes[3] ?? 0;
  if (version === 0) {
    return fail("bad_data");
  }
  if (version > FORMAT_VERSION) {
    return fail("newer_version");
  }
  if ((bytes[4] ?? 0) !== 0) {
    return fail("bad_data");
  }
  // Guard 5: the raw deflate payload, capped at the decompressed size.
  const payload = bytes.subarray(HEADER_BYTES);
  if (payload.length === 0) {
    return fail("bad_data");
  }
  const inflated = inflateCapped(payload, DECOMPRESSED_MAX);
  if (!inflated.ok) {
    return fail(inflated.error.code);
  }
  return { ok: true, value: inflated.value };
}

export function decodeCartridge(input: string | Uint8Array): Result<DecodedCartridge, DecodeError> {
  try {
    const unwrapped = unwrap(input);
    if (!unwrapped.ok) {
      return unwrapped;
    }
    // Guard 6: strict UTF-8 with a BOM kept as text, so a BOM fails the parse.
    let parsed: unknown;
    try {
      const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        unwrapped.value,
      );
      parsed = JSON.parse(text);
    } catch {
      return fail("bad_data");
    }
    const shape = readCartridgeShape(parsed);
    if (shape === null) {
      return fail("bad_data");
    }
    // Guard 7.
    if (newerVersion(shape.recipe)) {
      return fail("newer_version");
    }
    // Guard 8.
    const checked = validateRecipe(shape.recipe, DECODE_CTX);
    if (!checked.ok) {
      return { ok: false, error: { code: "invalid", errors: checked.error } };
    }
    const cartridge: Cartridge<ValidRecipe> = {
      recipe: checked.value,
      ...(shape.lineage === undefined ? {} : { lineage: shape.lineage }),
      ...(shape.genie === undefined ? {} : { genie: shape.genie }),
    };
    // Guard 9. Cannot fail after guard 8, but a failure is still a bad_data, never a throw.
    const id = cartridgeId(cartridge);
    if (!id.ok) {
      return fail("bad_data");
    }
    return { ok: true, value: { cartridge, id: id.value } };
  } catch {
    return fail("bad_data");
  }
}
