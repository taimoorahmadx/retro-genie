// Builds the console scene for one frame and draws it with the console renderer. The engine owns
// the choices: the scroll that follows the player, the screen shake, which sprites are sent (and
// when the sprite limits stop them), the art frame, the blink while hurt, and the HUD rows.
// Spec: game-schema-and-template-system, task 5.5 (design "Scene and HUD"). Requirements 3.10,
// 7.1, 7.7, 12.1 to 12.4.
import {
  type Framebuffer,
  fxFloor,
  LIMITS,
  metaSprite,
  renderScene,
  type Scene,
  type Shade,
  type Sprite,
  withHudText,
} from "@retrogenie/console";
import type { CompiledArtSlot } from "./compile";
import type { GameState } from "./state";

const SCREEN_W = LIMITS.screenWidth;
const SCREEN_H = LIMITS.screenHeight;
const TILE = LIMITS.tileSize;
const HUD_COLS = LIMITS.screenTilesX;
const HUD_ROWS = LIMITS.screenTilesY;
const TEXT_LINE = HUD_COLS;

// The shake moves the picture this many pixels, alternating each frame.
const SHAKE_PIXELS = 2;
// Each art frame of an animation shows for this many game frames.
const ART_FRAME_TICKS = 8;
// The hurt blink hides the player for this many frames, then shows it for as many.
const BLINK_FRAMES = 4;

const BACKDROP: Shade = 0;

// A sprite group under construction: the sprites sent so far and how many of them cover each
// screen line. Both feed the console limits (40 sprites a screen, 10 a line).
interface Layer {
  sprites: Sprite[];
  lines: number[];
}

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

// Puts the player's center at the middle of the screen, clamped so the view stays inside the level.
// A level that fits the screen gets scroll 0. `nudge` is the screen shake. It moves the clamped
// view and is clamped again, so a shake at an edge stays inside the level.
function scrollFor(center: number, levelPx: number, screenPx: number, nudge: number): number {
  const max = Math.max(0, levelPx - screenPx);
  const follow = clamp(center - Math.floor(screenPx / 2), 0, max);
  return clamp(follow + nudge, 0, max);
}

// A wrapping level wide enough to scroll gets a camera that wraps too, so the view never jumps
// back at the seam (D-108). The console draws no wrap-around, so the map sent to it has its first
// screen of columns copied again after its last column. A screen is 20 columns; one more covers a
// scroll that stops inside a tile.
const SEAM_COLUMNS = HUD_COLS + 1;
// Wider than the screen by the largest body, so a wrapped sprite position is never ambiguous.
const SEAMLESS_MIN_PX = SCREEN_W + 2 * TILE;
const seamCache = new WeakMap<Uint8Array, Uint8Array>();
const wrapPx = (value: number, span: number): number => ((value % span) + span) % span;
function seamCells(cells: Uint8Array, width: number, height: number): Uint8Array {
  const cached = seamCache.get(cells);
  if (cached) return cached;
  const wide = width + SEAM_COLUMNS;
  const out = new Uint8Array(wide * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < wide; x++) out[y * wide + x] = cells[y * width + (x % width)] ?? 0;
  }
  seamCache.set(cells, out);
  return out;
}
// The tiles of the art frame for this game frame. An animation advances one frame every 8 game
// frames and wraps around.
function frameOf(slot: CompiledArtSlot | undefined, frame: number): readonly number[] {
  const frames = slot?.frames ?? [];
  if (frames.length === 0) return [];
  return frames[Math.floor(frame / ART_FRAME_TICKS) % frames.length] ?? [];
}

// One 8 pixel sprite, or the four sprites of a 16 pixel body. Flipping mirrors the art, so a body
// that turns around keeps its outline.
function bodySprites(
  x: number,
  y: number,
  size: number,
  tiles: readonly number[],
  flipX: boolean,
): Sprite[] {
  if (size === 16) {
    const quad = [0, 1, 2, 3].map((i) => tiles[i] ?? 0) as [number, number, number, number];
    return metaSprite(x, y, quad, flipX, false);
  }
  return [{ x, y, tile: tiles[0] ?? 0, flipX, flipY: false }];
}

function isOnScreen(sprite: Sprite): boolean {
  return sprite.x < SCREEN_W && sprite.x + TILE > 0 && sprite.y < SCREEN_H && sprite.y + TILE > 0;
}

// Adds the on-screen sprites of one group, or reports that the group does not fit. A group is
// all or nothing, so an entity never shows part of its art. A group wholly off screen is skipped
// without using any budget, because the renderer would skip it too.
function addGroup(layer: Layer, group: readonly Sprite[]): boolean {
  const visible = group.filter(isOnScreen);
  if (visible.length === 0) return true;
  if (layer.sprites.length + visible.length > LIMITS.spritesPerScreen) return false;
  const lines = layer.lines.slice();
  for (const sprite of visible) {
    const top = Math.max(0, sprite.y);
    const bottom = Math.min(SCREEN_H, sprite.y + TILE);
    for (let y = top; y < bottom; y++) {
      lines[y] = (lines[y] ?? 0) + 1;
      if ((lines[y] ?? 0) > LIMITS.spritesPerLine) return false;
    }
  }
  layer.lines = lines;
  layer.sprites.push(...visible);
  return true;
}

// Splits the text into lines of 20 characters, one per screen column. The longest text the schema
// allows is 60 characters, so the lines fit the three bottom rows.
function textLines(text: string): string[] {
  const lines: string[] = [];
  for (let i = 0; i < text.length; i += TEXT_LINE) lines.push(text.slice(i, i + TEXT_LINE));
  return lines;
}

// The HUD: the first counter on row 0 with the health at the right edge, the second counter on
// row 1, and show_text on the bottom rows, ending on the last row.
function buildHud(state: GameState): Uint16Array {
  let hud = new Uint16Array(HUD_COLS * HUD_ROWS);
  const counterText = (index: number, row: number): void => {
    const label = state.def.counterLabels[index] ?? "";
    const value = state.counters[index] ?? 0;
    hud = withHudText(hud, 0, row, `${label} ${value}`);
  };
  if (state.counters.length > 0) counterText(0, 0);
  if (state.counters.length > 1) counterText(1, 1);

  const health = `HP ${state.playerHealth}`;
  hud = withHudText(hud, HUD_COLS - health.length, 0, health);

  const lines = textLines(state.hudText);
  lines.forEach((line, i) => {
    hud = withHudText(hud, 0, HUD_ROWS - lines.length + i, line);
  });
  return hud;
}

// Builds the scene for one frame. Reads the state only.
function buildScene(state: GameState): Scene {
  const level = state.def.levels[state.levelIndex];
  const size = state.def.playerSize;
  const playerX = fxFloor(state.player.x);
  const playerY = fxFloor(state.player.y);
  const half = Math.floor(size / 2);

  // A shake moves the picture 2 pixels left and right on alternate frames, for as long as it lasts.
  const shake = state.shake > 0 ? (state.frame % 2 === 0 ? -SHAKE_PIXELS : SHAKE_PIXELS) : 0;
  const levelWidth = (level?.width ?? 0) * TILE;
  const levelHeight = (level?.height ?? 0) * TILE;
  const seamless = level !== undefined && state.def.wrap && levelWidth >= SEAMLESS_MIN_PX;
  const scrollX = seamless
    ? wrapPx(playerX + half - Math.floor(SCREEN_W / 2) + shake, levelWidth)
    : scrollFor(playerX + half, levelWidth, SCREEN_W, shake);
  const scrollY = scrollFor(playerY + half, levelHeight, SCREEN_H, 0);
  // Screen X of a world X. With the wrapping camera, a body just left of the view stays left of it.
  const screenX = (worldX: number): number =>
    seamless ? wrapPx(worldX - scrollX + 2 * TILE, levelWidth) - 2 * TILE : worldX - scrollX;

  const layer: Layer = { sprites: [], lines: Array.from({ length: SCREEN_H }, () => 0) };

  // The player is sent first, so the renderer draws it over entities it overlaps. A hurt player
  // blinks: hidden for 4 frames, shown for 4 frames, and so on while the hurt window lasts.
  const hidden = state.hurtFrames > 0 && Math.floor(state.frame / BLINK_FRAMES) % 2 === 1;
  if (!hidden) {
    const tiles = frameOf(state.def.artSlots[state.def.player.artSlot], state.frame);
    addGroup(
      layer,
      bodySprites(screenX(playerX), playerY - scrollY, size, tiles, state.player.facing === -1),
    );
  }

  // Entities follow in ascending spawn index, so a lower index wins an overlap. The first group
  // that does not fit stops the list, and nothing after it is sent.
  for (const entity of state.entities) {
    const def = state.def.entityDefs[entity.def];
    if (!def) continue;
    const tiles = frameOf(state.def.artSlots[def.artSlot], state.frame);
    const group = bodySprites(
      screenX(fxFloor(entity.x)),
      fxFloor(entity.y) - scrollY,
      def.size,
      tiles,
      entity.dir === -1,
    );
    if (!addGroup(layer, group)) break;
  }

  return {
    tiles: state.def.tileBank,
    backdrop: BACKDROP,
    ...(level
      ? {
          background: {
            widthTiles: seamless ? level.width + SEAM_COLUMNS : level.width,
            heightTiles: level.height,
            cells: seamless ? seamCells(level.tiles, level.width, level.height) : level.tiles,
            scrollX,
            scrollY,
          },
        }
      : {}),
    sprites: layer.sprites,
    hud: buildHud(state),
  };
}

// Draws the frame. Reads the state only, and writes every pixel of the target. Without a target it
// makes a new framebuffer.
export function renderGame(state: GameState, target?: Framebuffer): Framebuffer {
  return renderScene(buildScene(state), target);
}
