import { LIMITS, packTile, type Result } from "@retrogenie/console";

/** Describes the first invalid cell (or `row: -1` for wrong row count) in an 8x8 tile grid. */
export interface GridError {
  readonly row: number;
  readonly col: number;
  readonly reason: string;
}

const TILE_SIDE = LIMITS.tileSize;
const TILE_PIXEL_COUNT = TILE_SIDE * TILE_SIDE;

function parseShade(ch: string): number | null {
  const code = ch.charCodeAt(0) - 48;
  return code >= 0 && code < LIMITS.shadeCount ? code : null;
}

/** Converts an 8x8 grid of `"0"`–`"3"` strings into 16 packed tile bytes via `packTile`. */
export function gridToTile(grid: readonly string[]): Result<Uint8Array, GridError> {
  if (grid.length !== TILE_SIDE) {
    return {
      ok: false,
      error: {
        row: -1,
        col: -1,
        reason: `expected ${TILE_SIDE} rows, got ${grid.length}`,
      },
    };
  }

  const pixels = new Uint8Array(TILE_PIXEL_COUNT);
  for (let row = 0; row < TILE_SIDE; row++) {
    const line = grid[row] ?? "";
    const checkLen = Math.min(line.length, TILE_SIDE);
    for (let col = 0; col < checkLen; col++) {
      const shade = parseShade(line[col] ?? "");
      if (shade === null) {
        return {
          ok: false,
          error: {
            row,
            col,
            reason: `invalid pixel '${line[col]}', expected '0'..'3'`,
          },
        };
      }
      pixels[row * TILE_SIDE + col] = shade;
    }
    if (line.length !== TILE_SIDE) {
      return {
        ok: false,
        error: {
          row,
          col: checkLen,
          reason: `expected ${TILE_SIDE} columns in row ${row}, got ${line.length}`,
        },
      };
    }
  }

  return { ok: true, value: packTile(pixels) };
}

function tileKey(tile: Uint8Array): string {
  let key = "";
  for (let i = 0; i < tile.length; i++) {
    const byte = tile[i] ?? 0;
    key += byte < 16 ? `0${byte.toString(16)}` : byte.toString(16);
  }
  return key;
}

/** Collects and de-duplicates packed 16-byte tiles up to `LIMITS.tileBankMax`. */
export class TileBankBuilder {
  private readonly tiles: Uint8Array[] = [];
  private readonly indexByKey = new Map<string, number>();

  /** Adds a 16-byte tile and returns its index, or an error if invalid or bank is full. */
  add(tile: Uint8Array): Result<number, string> {
    if (tile.length !== LIMITS.tileBytes) {
      return {
        ok: false,
        error: `expected ${LIMITS.tileBytes} tile bytes, got ${tile.length}`,
      };
    }

    const key = tileKey(tile);
    const existing = this.indexByKey.get(key);
    if (existing !== undefined) {
      return { ok: true, value: existing };
    }

    if (this.tiles.length >= LIMITS.tileBankMax) {
      return {
        ok: false,
        error: `tile bank full: limit ${LIMITS.tileBankMax}`,
      };
    }

    const index = this.tiles.length;
    this.tiles.push(new Uint8Array(tile));
    this.indexByKey.set(key, index);
    return { ok: true, value: index };
  }

  /** Builds a single `Uint8Array` containing all added tiles in index order. */
  build(): Uint8Array {
    const bank = new Uint8Array(this.tiles.length * LIMITS.tileBytes);
    for (let i = 0; i < this.tiles.length; i++) {
      const tile = this.tiles[i];
      if (tile !== undefined) {
        bank.set(tile, i * LIMITS.tileBytes);
      }
    }
    return bank;
  }
}
