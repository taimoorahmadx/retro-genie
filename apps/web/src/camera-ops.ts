// Pure avatar pipeline for the web app: frames in, a new recipe out. No DOM access, so Node tests
// can drive every branch. The modal (camera-modal.tsx) and the canvas helpers (camera-capture.ts)
// are the only parts that touch the browser.
import {
  type CameraError,
  framesToEditOps,
  type SpriteSize,
  type SpriteTiles,
} from "@retrogenie/camera";
import { applyOps, type EditContext, type ValidRecipe } from "@retrogenie/schema";

// The photo is shrunk to this long side and sent as a JPEG, so the upload stays near 50 KB and
// the vision model sees a small picture. The sprite is 8 or 16 pixels, so detail is not lost.
export const CAPTURE_MAX_SIDE = 384;

export type SelfieResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly say: string };

const NO_FIT_LINE = "This hero can't wear a new look. Try another game?";
const NO_ROOM_LINE = "This cartridge has no room for more faces. Pick a fresh game!";
const FIZZLED_LINE = "My magic fizzled. Try again?";

function sayFor(error: CameraError): string {
  return error.code === "tile_bank_full" ? NO_ROOM_LINE : NO_FIT_LINE;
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

// Builds the add and set ops for the hero's art slot, then applies them atomically. The frames
// replace the slot's whole animation, so a two frame walk stays a two frame walk. The input
// recipe is never changed. On any rejection the caller keeps the recipe it already has.
export function applyAvatar(
  recipe: ValidRecipe,
  frames: readonly SpriteTiles[],
  ctx: EditContext,
): SelfieResult<ValidRecipe> {
  const ops = framesToEditOps(frames, recipe);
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

// The photo does leave the device now: it goes to the server once, to be described, and is not kept.
export function privacyLine(size: SpriteSize): string {
  return `Your photo is only used to describe your look, then forgotten. Only ${size}×${size} pixels enter the cartridge.`;
}
