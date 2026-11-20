// photoToSprite: input checks in the order of R1.9 to R1.13, then the pure steps of dither.ts.
// Spec: camera-to-sprite, design C4. Requirements R1.1 to R1.14, R2.3.
import type { Result } from "@retrogenie/console";
import {
  atkinsonDither,
  cropSquare,
  downscaleArea,
  lumaHistogram,
  type SquareRegion,
  stretchLevels,
  stretchTable,
} from "./dither";
import { asByteArray, intrinsicLength, readProp } from "./safe-read";
import {
  type CameraError,
  err,
  ok,
  type PhotoOptions,
  type PixelBuffer,
  type SpriteSize,
  type SpriteTile,
  type SpriteTiles,
} from "./types";

export const PHOTO_PIXELS_MAX = 16_777_216;

interface Checked {
  readonly width: number;
  readonly data: Uint8Array | Uint8ClampedArray;
  readonly size: SpriteSize;
  readonly visibleShadesOnly: boolean;
  readonly region: SquareRegion;
}

function isPositiveSafeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

// Every value is read through readProp, so a throwing getter counts as an invalid value.
function checkInput(pixels: unknown, options: unknown): Result<Checked, CameraError> {
  if (typeof pixels !== "object" || pixels === null) return err("bad_dimensions");

  const width = readProp(pixels, "width");
  if (!isPositiveSafeInteger(width)) return err("bad_dimensions");
  const height = readProp(pixels, "height");
  if (!isPositiveSafeInteger(height)) return err("bad_dimensions");

  // Checked from the two numbers only, so no byte of data is read for an oversized claim.
  if (width * height > PHOTO_PIXELS_MAX) return err("too_many_pixels");

  const data = asByteArray(readProp(pixels, "data"));
  if (data === null) return err("bad_data");
  if (intrinsicLength(data) !== width * height * 4) return err("bad_data_length");

  if (options !== undefined && (typeof options !== "object" || options === null)) {
    return err("bad_options");
  }
  const sizeRaw = options === undefined ? undefined : readProp(options, "size");
  let size: SpriteSize;
  if (sizeRaw === undefined) size = 16;
  else if (sizeRaw === 8 || sizeRaw === 16) size = sizeRaw;
  else return err("bad_options");

  const visibleRaw = options === undefined ? undefined : readProp(options, "visibleShadesOnly");
  let visibleShadesOnly: boolean;
  if (visibleRaw === undefined) visibleShadesOnly = false;
  else if (typeof visibleRaw === "boolean") visibleShadesOnly = visibleRaw;
  else return err("bad_options");

  const cropRaw = options === undefined ? undefined : readProp(options, "crop");
  let region: Result<SquareRegion, CameraError>;
  if (cropRaw === undefined) {
    region = cropSquare(width, height, undefined);
  } else if (typeof cropRaw !== "object" || cropRaw === null) {
    return err("bad_crop");
  } else {
    region = cropSquare(width, height, {
      x: readProp(cropRaw, "x"),
      y: readProp(cropRaw, "y"),
      side: readProp(cropRaw, "side"),
    });
  }
  if (!region.ok) return region;

  return ok({ width, data, size, visibleShadesOnly, region: region.value });
}

// Shade 0 is transparent on the console, so the caller can ask for shades 1 to 3 only.
function liftShadeZero(shades: Uint8Array): void {
  for (let i = 0; i < shades.length; i++) {
    if (shades[i] === 0) shades[i] = 1;
  }
}

// Cuts the size x size grid into 8 x 8 tiles in Metasprite_Order (rows of tiles, left to right).
export function splitTiles(shades: Uint8Array, size: SpriteSize): SpriteTile[] {
  const tilesPerRow = size / 8;
  const tiles: SpriteTile[] = [];
  for (let tr = 0; tr < tilesPerRow; tr++) {
    for (let tc = 0; tc < tilesPerRow; tc++) {
      const tile: number[] = [];
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          tile.push(shades[(tr * 8 + y) * size + tc * 8 + x] as number);
        }
      }
      tiles.push(tile);
    }
  }
  return tiles;
}

// Shared by photoToSprite and bayerPhotoToSprite: only the dither step differs.
export function photoToSpriteWith(
  pixels: PixelBuffer,
  options: PhotoOptions | undefined,
  dither: (gray: Uint8Array, size: number) => Uint8Array,
): Result<SpriteTiles, CameraError> {
  try {
    const checked = checkInput(pixels, options);
    if (!checked.ok) return checked;
    const { width, data, size, visibleShadesOnly, region } = checked.value;
    const { low, high } = stretchLevels(
      lumaHistogram(data, width, region),
      region.side * region.side,
    );
    const gray = downscaleArea(data, width, region, stretchTable(low, high), size);
    const shades = dither(gray, size);
    if (visibleShadesOnly) liftShadeZero(shades);
    return ok({ size, tiles: splitTiles(shades, size) });
  } catch {
    // Reached only by a defect or a container that defeats every check above.
    return err("bad_data");
  }
}
export function photoToSprite(
  pixels: PixelBuffer,
  options?: PhotoOptions,
): Result<SpriteTiles, CameraError> {
  return photoToSpriteWith(pixels, options, atkinsonDither);
}
