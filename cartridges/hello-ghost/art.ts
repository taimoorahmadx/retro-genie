import { LIMITS, type Result } from "@retrogenie/console";
import {
  gridToTile,
  loadSprite,
  loadTileset,
  TileBankBuilder,
  windowTileGrids,
} from "@retrogenie/devkit";
import heroesLibrary from "../../assets/library/sprites/heroes.json";
import pickupsLibrary from "../../assets/library/sprites/pickups.json";
import cryptTileset from "../../assets/library/tilesets/crypt.json";

function unwrap<T, E>(res: Result<T, E>, label: string): T {
  if (!res.ok) {
    throw new Error(`hello-ghost art load failed (${label}): ${JSON.stringify(res.error)}`);
  }
  return res.value;
}

function addGrid(builder: TileBankBuilder, grid: readonly string[], label: string): number {
  const tile = unwrap(gridToTile(grid), label);
  return unwrap(builder.add(tile), label);
}

const crypt = unwrap(loadTileset(cryptTileset, "crypt"), "crypt tileset");
const ghostSprite = unwrap(loadSprite(heroesLibrary, "hero.flap_ghost"), "hero.flap_ghost");
const candleSprite = unwrap(loadSprite(pickupsLibrary, "candle.flame"), "candle.flame");

const floorDef = crypt.tiles.find((t) => t.name === "floor");
const wallDef = crypt.tiles.find((t) => t.name === "wall");
if (!floorDef || !wallDef) {
  throw new Error("hello-ghost: crypt tileset missing floor or wall tile");
}

const builder = new TileBankBuilder();

export const FLOOR_TILE = addGrid(builder, floorDef.rows, "crypt.floor");
export const WALL_TILE = addGrid(builder, wallDef.rows, "crypt.wall");

export const GHOST_FRAMES: readonly (readonly [number, number, number, number])[] =
  ghostSprite.frames.map((frame, frameIdx) => {
    const [tl, tr, bl, br] = frame;
    if (!tl || !tr || !bl || !br) {
      throw new Error(`hello-ghost: hero.flap_ghost frame ${frameIdx} must have 4 tiles`);
    }
    return [
      addGrid(builder, tl, `ghost.f${frameIdx}.tl`),
      addGrid(builder, tr, `ghost.f${frameIdx}.tr`),
      addGrid(builder, bl, `ghost.f${frameIdx}.bl`),
      addGrid(builder, br, `ghost.f${frameIdx}.br`),
    ] as const;
  });

export const CANDLE_FRAMES: readonly number[] = candleSprite.frames.map((frame, frameIdx) => {
  const [tileGrid] = frame;
  if (!tileGrid) {
    throw new Error(`hello-ghost: candle.flame frame ${frameIdx} missing tile`);
  }
  return addGrid(builder, tileGrid, `candle.f${frameIdx}`);
});

const baseBank = builder.build();
const baseTileCount = baseBank.length / LIMITS.tileBytes;
export const WINDOW_TILE_BASE = baseTileCount;

// Append the 9 window frame tiles consecutively because drawWindow indexes tileBase + 0..8.
const packedWindowTiles = windowTileGrids.map((grid, idx) =>
  unwrap(gridToTile(grid), `window.${idx}`),
);
const fullBank = new Uint8Array(baseBank.length + packedWindowTiles.length * LIMITS.tileBytes);
fullBank.set(baseBank, 0);
for (let i = 0; i < packedWindowTiles.length; i++) {
  const tile = packedWindowTiles[i];
  if (tile) {
    fullBank.set(tile, baseBank.length + i * LIMITS.tileBytes);
  }
}

export const TILE_BANK: Uint8Array = fullBank;
