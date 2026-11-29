import { fxCos, fxSin, type Result } from "@retrogenie/console";
import { gridToTile, TileBankBuilder } from "@retrogenie/devkit";

// All art here is original and drawn in code: tiles are 8 rows of shade digits 0-3.
// On sprites shade 0 is transparent, so the lightest visible sprite shade is 1.

function unwrap<T, E>(res: Result<T, E>, label: string): T {
  if (!res.ok) {
    throw new Error(`moon-drifter art load failed (${label}): ${JSON.stringify(res.error)}`);
  }
  return res.value;
}

const builder = new TileBankBuilder();

function add(grid: readonly string[], label: string): number {
  return unwrap(builder.add(unwrap(gridToTile(grid), label)), label);
}

// Space is shade 3 with a few pale stars, so the ship and rocks stand out against it.
const SPACE_GRID = Array.from({ length: 8 }, () => "33333333");
const STAR_A_GRID = [
  "33333333",
  "33333333",
  "33333333",
  "33133333",
  "33333333",
  "33333333",
  "33333233",
  "33333333",
];
const STAR_B_GRID = [
  "33333333",
  "33333323",
  "33333333",
  "33333333",
  "33333333",
  "31333333",
  "33333333",
  "33333333",
];

// The moon is a 16 x 16 disc, cut into four tiles. Doubled coordinates keep it all integer.
function moonRows(): readonly string[] {
  const rows: string[] = [];
  for (let py = 0; py < 16; py++) {
    let row = "";
    for (let px = 0; px < 16; px++) {
      const dx = 2 * px - 15;
      const dy = 2 * py - 15;
      const d2 = dx * dx + dy * dy;
      if (d2 > 225) {
        row += "3";
      } else if (d2 > 169 && dx + dy < -6) {
        row += "1";
      } else if ((px === 9 && py === 10) || (px === 5 && py === 6) || (px === 10 && py === 5)) {
        row += "3";
      } else {
        row += "2";
      }
    }
    rows.push(row);
  }
  return rows;
}

function moonTile(col: number, row: number): readonly string[] {
  return moonRows()
    .slice(row * 8, row * 8 + 8)
    .map((line) => line.slice(col * 8, col * 8 + 8));
}

// The ship is a triangle drawn at 16 headings with the console's fixed-point sin and cos.
// (u, v) are in half pixels: v runs along the heading, u across it.
function shipGrid(dir: number): readonly string[] {
  const s = fxSin(dir * 16);
  const c = fxCos(dir * 16);
  const rows: string[] = [];
  for (let py = 0; py < 8; py++) {
    let row = "";
    for (let px = 0; px < 8; px++) {
      const x = 2 * px - 7;
      const y = 7 - 2 * py;
      const v = x * s + y * c;
      const u = x * c - y * s;
      const absU = Math.abs(u);
      const reach = (8 * 256 - v) * 6;
      const inside = v >= -6 * 256 && v <= 8 * 256 && absU * 14 <= reach;
      if (!inside) {
        row += "0";
      } else if (absU <= 300 && v >= 0 && v <= 3 * 256) {
        row += "1";
      } else if (absU * 14 > reach - 256 * 28) {
        row += "1";
      } else {
        row += "2";
      }
    }
    rows.push(row);
  }
  return rows;
}

const GEM_GRIDS: readonly (readonly string[])[] = [
  ["00011000", "00122100", "01122110", "11222211", "01122110", "00122100", "00011000", "00000000"],
  ["00011000", "00111100", "01121110", "11211211", "01121110", "00111100", "00011000", "00000000"],
];

const ROCK_GRID = [
  "00111100",
  "01122210",
  "11222221",
  "12232221",
  "12222321",
  "12222221",
  "01122210",
  "00111100",
];

const FLAME_GRIDS: readonly (readonly string[])[] = [
  ["00000000", "00011000", "00122100", "00122100", "00011000", "00000000", "00000000", "00000000"],
  ["00000000", "00011000", "00111100", "00122100", "00122100", "00011000", "00000000", "00000000"],
];

export const SPACE_TILE = add(SPACE_GRID, "space");
export const STAR_A_TILE = add(STAR_A_GRID, "star.a");
export const STAR_B_TILE = add(STAR_B_GRID, "star.b");
export const MOON_TILES: readonly (readonly [number, number])[] = [0, 1].map(
  (row) =>
    [add(moonTile(0, row), `moon.${row}.0`), add(moonTile(1, row), `moon.${row}.1`)] as const,
);
export const SHIP_TILES: readonly number[] = Array.from({ length: 16 }, (_, dir) =>
  add(shipGrid(dir), `ship.${dir}`),
);
export const GEM_FRAMES: readonly number[] = GEM_GRIDS.map((g, i) => add(g, `gem.${i}`));
export const ROCK_TILE = add(ROCK_GRID, "rock");
export const FLAME_FRAMES: readonly number[] = FLAME_GRIDS.map((g, i) => add(g, `flame.${i}`));

export const TILE_BANK: Uint8Array = builder.build();
