// Ordered (Bayer 4x4) dithering. Unlike error diffusion, each pixel is decided on its own from
// its position, so the result has no drift and is stable when the photo changes a little.
import type { Result } from "@retrogenie/console";
import { photoToSpriteWith } from "./photo-to-sprite";
import type { CameraError, PhotoOptions, PixelBuffer, SpriteTiles } from "./types";

const BAYER_4X4: readonly number[] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
// Luma runs 0..255 and the four shades sit at 0, 85, 170, 255 (shade 3 darkest, shade 0 lightest).
// A pixel sits between two of them. It takes the upper one when its fraction of the way up exceeds
// the cell's threshold (m + 0.5) / 16. All integer: rem / 85 > (2m + 1) / 32.
export function bayerDither(gray: Uint8Array, size: number): Uint8Array {
  const out = new Uint8Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = gray[y * size + x] as number;
      const band = Math.min(2, Math.floor(v / 85));
      const rem = v - band * 85;
      const m = BAYER_4X4[(y & 3) * 4 + (x & 3)] as number;
      const level = band + (rem * 32 > (2 * m + 1) * 85 ? 1 : 0);
      out[y * size + x] = 3 - level;
    }
  }
  return out;
}
export function bayerPhotoToSprite(
  pixels: PixelBuffer,
  options?: PhotoOptions,
): Result<SpriteTiles, CameraError> {
  return photoToSpriteWith(pixels, options, bayerDither);
}
