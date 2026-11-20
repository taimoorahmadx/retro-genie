// Public entry point of @retrogenie/cartridge. Named re-exports only.
// Later tasks add the codec exports. For now only the types and constants are public.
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
