// Public entry point of @retrogenie/cartridge. Named re-exports only.
// Later tasks add the encode and decode exports. sha256 stays internal to the package.
export { fromShareText, toShareText } from "./base64url";
export { canonicalize } from "./canonicalize";
export { cartridgeId, makeLineage } from "./cartridge-id";
export {
  CANONICAL_MAX_DEPTH,
  CANONICAL_MAX_NODES,
  type CanonicalError,
  type Cartridge,
  type CartridgeId,
  DEFLATE_LEVEL,
  type DecodedCartridge,
  type DecodeError,
  type DecodeErrorCode,
  type EncodedCartridge,
  type EncodeError,
  type EncodeErrorCode,
  FORMAT_VERSION,
  HEADER_BYTES,
  INFLATE_SLICE_BYTES,
  type Lineage,
  MAGIC,
  type Result,
  SHARE_TEXT_MAX_CHARS,
  SIZE_UNKNOWN,
} from "./types";
