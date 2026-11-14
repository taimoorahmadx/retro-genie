// Scene types, HUD cell helpers, the four-sprite metaSprite builder, and checkScene.
// checkScene is for engine tests and the MCP server. The renderer never stops on a bad
// scene; it draws what it can and players see blanks, not crashes.
// Spec: console-runtime, task 8.1. Requirements 4.4, 4.7, 5.7, 5.8.

import { textToGlyphs } from "./font";
import type { Shade } from "./framebuffer";
import { LIMITS } from "./limits";

export interface Sprite {
  readonly x: number;
  readonly y: number;
  readonly tile: number;
  readonly flipX: boolean;
  readonly flipY: boolean;
}

export interface BackgroundMap {
  readonly widthTiles: number;
  readonly heightTiles: number;
  readonly cells: Uint8Array;
  readonly scrollX: number;
  readonly scrollY: number;
}

export interface Scene {
  readonly tiles: Uint8Array;
  readonly backdrop: Shade;
  readonly background?: BackgroundMap;
  readonly sprites: readonly Sprite[];
  readonly hud?: Uint16Array;
}

// Detail is a short human-readable sentence. Its shape is not part of the contract,
// so callers should branch on code, not on detail.
export interface SceneIssue {
  readonly code: SceneIssueCode;
  readonly detail: string;
}

export type SceneIssueCode =
  | "tile_bank_partial"
  | "tile_bank_too_large"
  | "background_size"
  | "background_cells_length"
  | "background_tile_missing"
  | "sprite_tile_missing"
  | "not_integer"
  | "sprites_over_screen_limit"
  | "sprites_over_line_limit"
  | "hud_length"
  | "hud_cell_invalid";

export const HUD_EMPTY = 0;
export const HUD_TILE_BASE = 0x100;
export const HUD_GLYPH_BASE = 0x200;

const HUD_CELLS = LIMITS.screenTilesX * LIMITS.screenTilesY;
const HUD_TILE_LAST = HUD_TILE_BASE + LIMITS.tileBankMax - 1;
const HUD_GLYPH_LAST = HUD_GLYPH_BASE + LIMITS.glyphCount - 1;

export function hudTile(t: number): number {
  return HUD_TILE_BASE + t;
}

export function hudGlyph(g: number): number {
  return HUD_GLYPH_BASE + g;
}

// Returns a copy. Text is clipped at the row end rather than wrapped, so a line of text
// never lands on the row below it.
export function withHudText(
  hud: Uint16Array,
  col: number,
  row: number,
  text: string,
): Uint16Array<ArrayBuffer> {
  const out = new Uint16Array(hud);
  if (row < 0 || row >= LIMITS.screenTilesY) {
    return out;
  }
  const glyphs = textToGlyphs(text);
  const rowStart = row * LIMITS.screenTilesX;
  for (let i = 0; i < glyphs.length; i++) {
    const c = col + i;
    if (c >= LIMITS.screenTilesX) {
      break;
    }
    if (c < 0) {
      continue;
    }
    out[rowStart + c] = hudGlyph(glyphs[i] ?? 0);
  }
  return out;
}

// Tile order is top-left, top-right, bottom-left, bottom-right. A flip mirrors the
// tile choice (which tile sits where) and sets the flip bit on each sprite. The
// positions stay put, so the sprite grid does not move when the entity turns.
export function metaSprite(
  x: number,
  y: number,
  tiles: readonly [number, number, number, number],
  flipX: boolean,
  flipY: boolean,
): Sprite[] {
  const sprites: Sprite[] = [];
  for (let slot = 0; slot < 4; slot++) {
    const col = slot % 2;
    const row = slot >> 1;
    const srcCol = flipX ? 1 - col : col;
    const srcRow = flipY ? 1 - row : row;
    sprites.push({
      x: x + col * LIMITS.tileSize,
      y: y + row * LIMITS.tileSize,
      tile: tiles[srcRow * 2 + srcCol] ?? 0,
      flipX,
      flipY,
    });
  }
  return sprites;
}

function isScreenLine(line: number): boolean {
  return line >= 0 && line < LIMITS.screenHeight;
}

function isMapSize(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= LIMITS.mapMaxTiles;
}

// Only the first spritesPerScreen sprites are drawn, so only they count toward line
// budgets. Sprites that the renderer skips must not produce line warnings.
function checkSpriteLines(sprites: readonly Sprite[], issues: SceneIssue[]): void {
  const perLine = new Map<number, number>();
  const considered = sprites.slice(0, LIMITS.spritesPerScreen);
  for (const sprite of considered) {
    if (!Number.isInteger(sprite.x) || !Number.isInteger(sprite.y)) {
      continue;
    }
    const onScreenHorizontally = sprite.x < LIMITS.screenWidth && sprite.x + LIMITS.tileSize > 0;
    if (!onScreenHorizontally) {
      continue;
    }
    const height = LIMITS.tileSize;
    for (let line = sprite.y; line < sprite.y + height; line++) {
      if (isScreenLine(line)) {
        perLine.set(line, (perLine.get(line) ?? 0) + 1);
      }
    }
  }
  const lines = [...perLine.keys()].sort((a, b) => a - b);
  for (const line of lines) {
    const count = perLine.get(line) ?? 0;
    if (count > LIMITS.spritesPerLine) {
      issues.push({
        code: "sprites_over_line_limit",
        detail: `line ${line}: ${count} sprites, limit ${LIMITS.spritesPerLine}`,
      });
    }
  }
}

function isValidHudCell(value: number): boolean {
  if (value === HUD_EMPTY) {
    return true;
  }
  if (value >= HUD_TILE_BASE && value <= HUD_TILE_LAST) {
    return true;
  }
  return value >= HUD_GLYPH_BASE && value <= HUD_GLYPH_LAST;
}

// Reports every problem it finds and never changes the scene. A bad background or HUD is
// reported once and skipped by the renderer, so the rest of the scene still checks.
export function checkScene(scene: Scene): SceneIssue[] {
  const issues: SceneIssue[] = [];
  const tileCount = Math.floor(scene.tiles.length / LIMITS.tileBytes);

  if (scene.tiles.length % LIMITS.tileBytes !== 0) {
    issues.push({
      code: "tile_bank_partial",
      detail: `bank is ${scene.tiles.length} bytes, not a multiple of ${LIMITS.tileBytes}`,
    });
  }
  if (tileCount > LIMITS.tileBankMax) {
    issues.push({
      code: "tile_bank_too_large",
      detail: `bank has ${tileCount} tiles, limit ${LIMITS.tileBankMax}`,
    });
  }

  const background = scene.background;
  if (background) {
    const { widthTiles, heightTiles, cells } = background;
    if (!isMapSize(widthTiles) || !isMapSize(heightTiles)) {
      issues.push({
        code: "background_size",
        detail: `map is ${widthTiles} x ${heightTiles} tiles, limit ${LIMITS.mapMaxTiles}`,
      });
    } else if (cells.length !== widthTiles * heightTiles) {
      issues.push({
        code: "background_cells_length",
        detail: `cells has ${cells.length} entries, map needs ${widthTiles * heightTiles}`,
      });
    } else if (cells.some((cell) => cell >= tileCount)) {
      issues.push({
        code: "background_tile_missing",
        detail: `a cell names a tile beyond the bank of ${tileCount}`,
      });
    }
    if (!Number.isInteger(background.scrollX)) {
      issues.push({ code: "not_integer", detail: "background scrollX is not an integer" });
    }
    if (!Number.isInteger(background.scrollY)) {
      issues.push({ code: "not_integer", detail: "background scrollY is not an integer" });
    }
  }

  const sprites = scene.sprites;
  if (sprites.length > LIMITS.spritesPerScreen) {
    issues.push({
      code: "sprites_over_screen_limit",
      detail: `${sprites.length} sprites, limit ${LIMITS.spritesPerScreen}`,
    });
  }

  let reportedNonInteger = false;
  let reportedMissingTile = false;
  for (const sprite of sprites) {
    if (!reportedNonInteger && (!Number.isInteger(sprite.x) || !Number.isInteger(sprite.y))) {
      issues.push({ code: "not_integer", detail: "a sprite position is not an integer" });
      reportedNonInteger = true;
    }
    const tileOk = Number.isInteger(sprite.tile) && sprite.tile >= 0 && sprite.tile < tileCount;
    if (!reportedMissingTile && !tileOk) {
      issues.push({ code: "sprite_tile_missing", detail: `a sprite names tile ${sprite.tile}` });
      reportedMissingTile = true;
    }
  }
  checkSpriteLines(sprites, issues);

  const hud = scene.hud;
  if (hud) {
    if (hud.length !== HUD_CELLS) {
      issues.push({
        code: "hud_length",
        detail: `HUD has ${hud.length} cells, needs ${HUD_CELLS}`,
      });
    } else {
      const bad = hud.findIndex((cell) => !isValidHudCell(cell));
      if (bad !== -1) {
        issues.push({
          code: "hud_cell_invalid",
          detail: `HUD cell ${bad} has value ${hud[bad]}`,
        });
      }
    }
  }

  return issues;
}
