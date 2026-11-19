import type { Result } from "@retrogenie/console";

export interface PixelBuffer {
  readonly width: number;
  readonly height: number;
  // RGBA, 4 bytes per pixel, row-major.
  readonly data: Uint8Array | Uint8ClampedArray;
}

export interface PhotoCrop {
  readonly x: number;
  readonly y: number;
  readonly side: number;
}

export type SpriteSize = 8 | 16;

export interface PhotoOptions {
  readonly size?: SpriteSize;
  readonly visibleShadesOnly?: boolean;
  readonly crop?: PhotoCrop;
}

// 64 integers 0..3, row-major, a valid argument for packTile in @retrogenie/console.
export type SpriteTile = readonly number[];

export interface SpriteTiles {
  readonly size: SpriteSize;
  readonly tiles: readonly SpriteTile[];
}

export const CAMERA_ERROR_CODES = [
  "bad_dimensions",
  "too_many_pixels",
  "bad_data",
  "bad_data_length",
  "bad_options",
  "bad_crop",
  "unknown_slot",
  "size_mismatch",
  "bad_tiles",
  "tile_bank_full",
] as const;

export type CameraErrorCode = (typeof CAMERA_ERROR_CODES)[number];

export interface CameraError {
  readonly code: CameraErrorCode;
}

// console exports only the Result type, so the helpers live here instead of redefining Result.
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = (code: CameraErrorCode): Result<never, CameraError> => ({
  ok: false,
  error: { code },
});
