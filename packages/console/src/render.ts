// Scanline renderer for one frame: backdrop, background, sprites with per-screen and
// per-line caps, then the opaque HUD. Pure and deterministic; it never reads the clock or
// random numbers. Spec: console-runtime, task 8.3. Requirements 2.1, 2.3, 4.1 to 4.3, 4.6,
// 5.1 to 5.6, 15.2. Design section 5 "Scene and layers".
import { FONT_BANK } from "./font";
import { createFramebuffer, type Framebuffer } from "./framebuffer";
import { LIMITS } from "./limits";
import type { BackgroundMap, Scene, Sprite } from "./scene";
import { tilePixel } from "./tile";

const WIDTH = LIMITS.screenWidth;
const HEIGHT = LIMITS.screenHeight;
const TILE = LIMITS.tileSize;
const SHADE_MASK = LIMITS.shadeCount - 1;
const HUD_COLS = LIMITS.screenTilesX;
const HUD_CELLS = LIMITS.screenTilesX * LIMITS.screenTilesY;
// Hand-written so the renderer does not depend on the scene module's private constants.
const HUD_TILE_BASE = 0x100;
const HUD_TILE_LAST = HUD_TILE_BASE + LIMITS.tileBankMax - 1;
const HUD_GLYPH_BASE = 0x200;
const HUD_GLYPH_LAST = HUD_GLYPH_BASE + LIMITS.glyphCount - 1;

// Every numeric field goes through `| 0` (ToInt32). Fractions truncate toward zero, and
// NaN or Infinity read as 0, so every engine reads the same integer.

// Sprites past this index are never considered, even if they sit in empty screen space.
const SPRITE_SLOTS = LIMITS.spritesPerScreen;

// Returns the background only if it is usable. A bad map is ignored, and the backdrop
// shows instead, so one malformed map cannot stop the frame from rendering.
function usableBackground(background: BackgroundMap | undefined): BackgroundMap | undefined {
  if (!background) {
    return undefined;
  }
  const w = background.widthTiles | 0;
  const h = background.heightTiles | 0;
  if (w < 1 || w > LIMITS.mapMaxTiles || h < 1 || h > LIMITS.mapMaxTiles) {
    return undefined;
  }
  if (background.cells.length !== w * h) {
    return undefined;
  }
  return background;
}

function fillBackground(
  fb: Framebuffer,
  tiles: Uint8Array,
  tileCount: number,
  background: BackgroundMap,
): void {
  const widthTiles = background.widthTiles | 0;
  const heightTiles = background.heightTiles | 0;
  const scrollX = background.scrollX | 0;
  const scrollY = background.scrollY | 0;
  const mapWidth = widthTiles * TILE;
  const mapHeight = heightTiles * TILE;
  for (let y = 0; y < HEIGHT; y++) {
    const my = y + scrollY;
    const rowInMap = my >= 0 && my < mapHeight;
    for (let x = 0; x < WIDTH; x++) {
      const mx = x + scrollX;
      if (!rowInMap || mx < 0 || mx >= mapWidth) {
        continue;
      }
      const cell = background.cells[(my >> 3) * widthTiles + (mx >> 3)] ?? 0;
      // A cell past the bank is a blank tile (shade 0), not the backdrop.
      fb[y * WIDTH + x] = cell < tileCount ? tilePixel(tiles, cell, mx, my) : 0;
    }
  }
}

// Sprites eligible on one line, in list order, capped at spritesPerLine. A sprite fully
// off screen horizontally is not eligible, so it does not use up the line budget.
function spritesOnLine(sprites: readonly Sprite[], line: number): number[] {
  const picked: number[] = [];
  const count = Math.min(sprites.length, SPRITE_SLOTS);
  for (let i = 0; i < count && picked.length < LIMITS.spritesPerLine; i++) {
    const sprite = sprites[i];
    if (!sprite) {
      continue;
    }
    const sy = sprite.y | 0;
    const sx = sprite.x | 0;
    if (line < sy || line >= sy + TILE) {
      continue;
    }
    if (sx >= WIDTH || sx + TILE <= 0) {
      continue;
    }
    picked.push(i);
  }
  return picked;
}

function drawSpritesOnLine(
  fb: Framebuffer,
  tiles: Uint8Array,
  tileCount: number,
  sprites: readonly Sprite[],
  line: number,
  picked: readonly number[],
): void {
  const rowStart = line * WIDTH;
  for (let x = 0; x < WIDTH; x++) {
    // Earlier sprites in the list win, so the first opaque pixel found is the one shown.
    for (const index of picked) {
      const sprite = sprites[index];
      if (!sprite) {
        continue;
      }
      const sx = sprite.x | 0;
      const sy = sprite.y | 0;
      const px = x - sx;
      if (px < 0 || px >= TILE) {
        continue;
      }
      const tile = sprite.tile | 0;
      if (tile < 0 || tile >= tileCount) {
        continue;
      }
      const py = line - sy;
      const srcX = sprite.flipX ? TILE - 1 - px : px;
      const srcY = sprite.flipY ? TILE - 1 - py : py;
      const shade = tilePixel(tiles, tile, srcX, srcY);
      if (shade !== 0) {
        fb[rowStart + x] = shade;
        break;
      }
    }
  }
}

// Each non-empty cell covers its whole 8 × 8 area, including shade 0, so HUD text stays
// readable over busy art. A value that is neither empty, a tile, nor a glyph is skipped.
function drawHud(fb: Framebuffer, tiles: Uint8Array, tileCount: number, hud: Uint16Array): void {
  for (let cell = 0; cell < HUD_CELLS; cell++) {
    const value = hud[cell] ?? 0;
    let bank: Uint8Array;
    let index: number;
    let inBank: boolean;
    if (value >= HUD_TILE_BASE && value <= HUD_TILE_LAST) {
      bank = tiles;
      index = value - HUD_TILE_BASE;
      inBank = index < tileCount;
    } else if (value >= HUD_GLYPH_BASE && value <= HUD_GLYPH_LAST) {
      bank = FONT_BANK;
      index = value - HUD_GLYPH_BASE;
      inBank = true;
    } else {
      continue;
    }
    const originX = (cell % HUD_COLS) * TILE;
    const originY = Math.floor(cell / HUD_COLS) * TILE;
    for (let py = 0; py < TILE; py++) {
      for (let px = 0; px < TILE; px++) {
        // A HUD tile past the bank draws as a blank tile, same as a background cell.
        const shade = inBank ? tilePixel(bank, index, px, py) : 0;
        fb[(originY + py) * WIDTH + originX + px] = shade;
      }
    }
  }
}

// Renders one frame. Every pixel is written on every call, so a reused target never shows
// old contents. The scene is only read, never changed.
export function renderScene(scene: Scene, target?: Framebuffer): Framebuffer {
  const fb = target ?? createFramebuffer();
  const tiles = scene.tiles;
  const tileCount = Math.floor(tiles.length / LIMITS.tileBytes);
  const backdrop = (scene.backdrop | 0) & SHADE_MASK;

  fb.fill(backdrop);

  const background = usableBackground(scene.background);
  if (background) {
    fillBackground(fb, tiles, tileCount, background);
  }

  const sprites = scene.sprites;
  for (let line = 0; line < HEIGHT; line++) {
    const picked = spritesOnLine(sprites, line);
    if (picked.length > 0) {
      drawSpritesOnLine(fb, tiles, tileCount, sprites, line, picked);
    }
  }

  const hud = scene.hud;
  if (hud && hud.length === HUD_CELLS) {
    drawHud(fb, tiles, tileCount, hud);
  }

  return fb;
}
