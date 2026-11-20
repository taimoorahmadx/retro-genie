// Cartridge id and lineage (design C4). Pure: no clock, no random source, no environment.
// Spec: cartridge-format, task 1.2. Requirements 1.4, 1.6, 1.7, 1.8.
import { toShareText } from "./base64url";
import { canonicalize } from "./canonicalize";
import { sha256 } from "./sha256";
import type { CanonicalError, Cartridge, CartridgeId, Lineage, Result } from "./types";

// The id is 16 bytes of the hash: 22 base64url characters, short enough for a share link.
const ID_BYTES = 16;

export function cartridgeId(cartridge: Cartridge): Result<CartridgeId, CanonicalError> {
  const bytes = canonicalize(cartridge);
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
