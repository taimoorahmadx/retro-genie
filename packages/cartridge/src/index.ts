// Public entry point of @retrogenie/cartridge. Named re-exports only.
// sha256, the envelope, and inflateCapped stay internal.
export { fromShareText, toShareText } from "./base64url";
export { canonicalize } from "./canonicalize";
export { cartridgeId, makeLineage } from "./cartridge-id";
export { decodeCartridge } from "./decode";
export { encodeCartridge } from "./encode";
export { readGenieMeta } from "./genie-meta";
export {
  buildFragmentLink,
  buildSeedLink,
  FRAGMENT_LINK_MAX_CHARS,
  type LinkFragment,
  parseFragmentHash,
  parseLinkFragment,
  QR_MAX_LINK_CHARS,
  type ShareDecision,
  shareDecision,
} from "./share-link";
export { cartridgeSizeFns } from "./size-fns";
export {
  CANONICAL_MAX_DEPTH,
  CANONICAL_MAX_NODES,
  type CanonicalError,
  type Cartridge,
  type CartridgeGenieMeta,
  type CartridgeId,
  DEFLATE_LEVEL,
  type DecodedCartridge,
  type DecodeError,
  type DecodeErrorCode,
  type EncodedCartridge,
  type EncodeError,
  type EncodeErrorCode,
  FORMAT_VERSION,
  GENIE_FORM_MAX_BYTES,
  HEADER_BYTES,
  INFLATE_SLICE_BYTES,
  type Lineage,
  MAGIC,
  type Result,
  SHARE_TEXT_MAX_CHARS,
  SIZE_UNKNOWN,
} from "./types";
