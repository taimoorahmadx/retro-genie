// Types and constants for the cartridge envelope (design C1).
// Spec: cartridge-format, task 1.1. Requirements 1.1, 1.2, 1.3, 1.4, 1.6, 1.7, 1.8, 2.6, 2.11.
import { type EditError, type Recipe, SCHEMA_LIMITS, type ValidRecipe } from "@retrogenie/schema";

// Local copy of the console result shape. Cartridge imports only schema (tech-conventions).
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

// 22 base64url characters.
export type CartridgeId = string;

export interface Lineage {
  readonly parentId: CartridgeId;
  readonly rootId: CartridgeId;
  readonly generation: number;
}

// D-112: marks a cartridge the genie made, and keeps what it needs to rebuild the game for a
// follow-up wish. `form` is opaque here: this package imports only schema, so the genie
// re-validates it with its own DirectorFormSchema before use.
export interface CartridgeGenieMeta {
  readonly origin: "genie";
  // Integer 0..2^32-1.
  readonly seed: number;
  // A JSON object of at most GENIE_FORM_MAX_BYTES bytes, canonical form.
  readonly form?: Readonly<Record<string, unknown>>;
}
export interface Cartridge<R extends Recipe = Recipe> {
  readonly recipe: R;
  readonly lineage?: Lineage;
  readonly genie?: CartridgeGenieMeta;
}

export interface CanonicalError {
  readonly code: "not_canonical_value";
}

export type EncodeErrorCode = "too_large" | "invalid" | "not_canonical_value";

export interface EncodeError {
  readonly code: EncodeErrorCode;
}

export type DecodeErrorCode =
  | "too_large"
  | "bad_encoding"
  | "not_a_cartridge"
  | "newer_version"
  | "bad_data"
  | "invalid";

// `errors` is set only when code is "invalid": the schema errors in the order validateRecipe returned them.
export interface DecodeError {
  readonly code: DecodeErrorCode;
  readonly errors?: readonly EditError[];
}

export interface EncodedCartridge {
  readonly bytes: Uint8Array;
  readonly id: CartridgeId;
}

export interface DecodedCartridge {
  readonly cartridge: Cartridge<ValidRecipe>;
  readonly id: CartridgeId;
}

export const GENIE_FORM_MAX_BYTES = 1024;
export const FORMAT_VERSION = 1;
export const MAGIC = [0x52, 0x47, 0x43] as const; // "RGC"
export const HEADER_BYTES = 5; // magic, formatVersion, flags
export const DEFLATE_LEVEL = 6;
export const INFLATE_SLICE_BYTES = 64;
export const CANONICAL_MAX_DEPTH = 64;
export const CANONICAL_MAX_NODES = 1_000_000;
export const SIZE_UNKNOWN = Number.MAX_SAFE_INTEGER;
// ceil(cartridgeCompressedMax * 4 / 3) = 87,382: the longest unpadded base64url text of a legal envelope.
export const SHARE_TEXT_MAX_CHARS = Math.ceil((SCHEMA_LIMITS.cartridgeCompressedMax * 4) / 3);
