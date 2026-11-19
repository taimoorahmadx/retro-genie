// Pure selfie pipeline: pixels in, edit ops and a new recipe out. No DOM access, so Node tests
// can drive every branch. The modal (camera-modal.tsx) and the canvas helpers
// (camera-capture.ts) are the only parts that touch the browser.
// Spec: camera-to-sprite (the package half). The web hook is vibe-coded, see docs/deferred.md row 7.
import {
  bayerPhotoToSprite,
  type CameraError,
  type PixelBuffer,
  photoToSprite,
  type SpriteSize,
  type SpriteTiles,
  spriteToEditOps,
} from "@retrogenie/camera";
import { applyOps, type EditContext, type ValidRecipe } from "@retrogenie/schema";

export type DitherMode = "atkinson" | "bayer";

// Phone photos run to 12 megapixels or more. Everything is shrunk to this long side before any
// pixel is read, so a 48 MB buffer never exists. The sprite is 8 or 16 pixels, so detail is not lost.
export const CAPTURE_MAX_SIDE = 512;

export type SelfieResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly say: string };

const NO_PHOTO_LINE = "I couldn't read that photo. Try another one?";
const NO_FIT_LINE = "This hero can't wear a selfie. Try another game?";
const NO_ROOM_LINE = "This cartridge has no room for more faces. Pick a fresh game!";
const FIZZLED_LINE = "My magic fizzled. Try again?";

// Only the codes that can come from the photo or the recipe are listed. Anything else is a defect,
// and gets the same soft line as a photo problem.
function sayFor(error: CameraError): string {
  switch (error.code) {
    case "size_mismatch":
    case "unknown_slot":
    case "bad_tiles":
      return NO_FIT_LINE;
    case "tile_bank_full":
      return NO_ROOM_LINE;
    default:
      return NO_PHOTO_LINE;
  }
}

// The slice of a recipe this module reads. A ValidRecipe is assignable to it.
interface PlayerView {
  readonly player: { readonly artSlot: string; readonly size: SpriteSize };
  readonly assets: readonly { readonly id: string; readonly kind: string }[];
  readonly artSlots: readonly {
    readonly id: string;
    readonly frames: readonly (readonly string[])[];
  }[];
}

// Shrinks to fit inside max x max and keeps the aspect ratio. Never enlarges, never returns 0.
export function fitWithin(
  width: number,
  height: number,
  max: number = CAPTURE_MAX_SIDE,
): { readonly width: number; readonly height: number } {
  if (!(width >= 1) || !(height >= 1) || !Number.isFinite(width) || !Number.isFinite(height)) {
    return { width: 1, height: 1 };
  }
  const w = Math.floor(width);
  const h = Math.floor(height);
  const longest = Math.max(w, h);
  if (longest <= max) return { width: w, height: h };
  const scale = max / longest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

// The size comes from the recipe, so an 8 x 8 hero gets an 8 x 8 selfie. Shade 0 is transparent
// on the console, so visibleShadesOnly keeps the face solid (decided with the human).
export function makeSelfieSprite(
  pixels: PixelBuffer,
  dither: DitherMode,
  recipe: Pick<PlayerView, "player">,
): SelfieResult<SpriteTiles> {
  const options = { size: recipe.player.size, visibleShadesOnly: true } as const;
  const result =
    dither === "bayer" ? bayerPhotoToSprite(pixels, options) : photoToSprite(pixels, options);
  return result.ok ? { ok: true, value: result.value } : { ok: false, say: sayFor(result.error) };
}

// Builds the add and set ops for the hero's art slot, then applies them atomically. The input
// recipe is never changed. On any rejection the caller keeps the recipe it already has.
export function applySelfie(
  recipe: ValidRecipe,
  sprite: SpriteTiles,
  ctx: EditContext,
): SelfieResult<ValidRecipe> {
  const ops = spriteToEditOps(sprite, recipe);
  if (!ops.ok) return { ok: false, say: sayFor(ops.error) };
  const applied = applyOps(recipe, ops.value, ctx);
  return applied.ok ? { ok: true, value: applied.value } : { ok: false, say: FIZZLED_LINE };
}

// Lays the tiles out as one size x size picture in the given palette colors (0xRRGGBB, one per
// shade), as RGBA bytes for putImageData. Tiles are in rows, left to right (Metasprite_Order).
export function spriteToRgba(
  sprite: SpriteTiles,
  colors: readonly number[],
): Uint8ClampedArray<ArrayBuffer> {
  const { size, tiles } = sprite;
  const perRow = size / 8;
  const out = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < tiles.length; i++) {
    const tile = tiles[i];
    if (tile === undefined) continue;
    const originX = (i % perRow) * 8;
    const originY = Math.floor(i / perRow) * 8;
    for (let n = 0; n < 64; n++) {
      const x = originX + (n % 8);
      const y = originY + Math.floor(n / 8);
      const color = colors[tile[n] ?? 0] ?? 0;
      const at = (y * size + x) * 4;
      out[at] = (color >> 16) & 255;
      out[at + 1] = (color >> 8) & 255;
      out[at + 2] = color & 255;
      out[at + 3] = 255;
    }
  }
  return out;
}

export function privacyLine(size: SpriteSize): string {
  return `Your photo never leaves this device. Only ${size}×${size} pixels enter the cartridge.`;
}
