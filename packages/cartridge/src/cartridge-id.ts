// Cartridge id and lineage (design C4). Pure: no clock, no random source, no environment.
// Spec: cartridge-format, task 1.2. Requirements 1.4, 1.6, 1.7, 1.8.
import { toShareText } from "./base64url";
import { canonicalize } from "./canonicalize";
import { sha256 } from "./sha256";
import type { CanonicalError, Cartridge, CartridgeId, Lineage, Result } from "./types";

// The id is 16 bytes of the hash: 22 base64url characters, short enough for a share link.
const ID_BYTES = 16;

export function cartridgeId(cartridge: Cartridge): Result<CartridgeId, CanonicalError> {
  // D-112: the genie meta is about how the cartridge was made, not what it is, so the id never
  // covers it. A remix, a share and a shelf copy of one game keep one id.
  const identity: unknown = Object.hasOwn(cartridge, "genie")
    ? cartridge.lineage === undefined
      ? { recipe: cartridge.recipe }
      : { recipe: cartridge.recipe, lineage: cartridge.lineage }
    : cartridge;
  const bytes = canonicalize(identity);
  if (!bytes.ok) {
    return bytes;
  }
  return { ok: true, value: toShareText(sha256(bytes.value).subarray(0, ID_BYTES)) };
}

export function makeLineage(parent: Cartridge): Result<Lineage, CanonicalError> {
  const parentId = cartridgeId(parent);
  if (!parentId.ok) {
    return parentId;
  }
  const generation = (parent.lineage?.generation ?? 0) + 1;
  if (!Number.isSafeInteger(generation)) {
    return { ok: false, error: { code: "not_canonical_value" } };
  }
  return {
    ok: true,
    value: {
      parentId: parentId.value,
      rootId: parent.lineage?.rootId ?? parentId.value,
      generation,
    },
  };
}

// Only plain objects count as cartridge parts. Class instances and arrays are rejected, and a
// throwing proxy surfaces in the caller's try/catch.
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const LINEAGE_KEYS = new Set(["parentId", "rootId", "generation"]);

function ownDataValue(source: Record<string, unknown>, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(source, key);
  if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) {
    return undefined;
  }
  return descriptor.value;
}

// Returns a fresh Lineage built from checked fields, or null. Shared by encode and decode.
export function readLineage(value: unknown): Lineage | null {
  if (!isPlainObject(value)) {
    return null;
  }
  const keys = Reflect.ownKeys(value);
  if (keys.length !== LINEAGE_KEYS.size) {
    return null;
  }
  for (const key of keys) {
    if (typeof key !== "string" || !LINEAGE_KEYS.has(key)) {
      return null;
    }
  }
  const parentId = ownDataValue(value, "parentId");
  const rootId = ownDataValue(value, "rootId");
  const generation = ownDataValue(value, "generation");
  if (
    typeof parentId !== "string" ||
    typeof rootId !== "string" ||
    typeof generation !== "number" ||
    !ID_PATTERN.test(parentId) ||
    !ID_PATTERN.test(rootId) ||
    !Number.isSafeInteger(generation) ||
    generation < 1
  ) {
    return null;
  }
  return { parentId, rootId, generation };
}
