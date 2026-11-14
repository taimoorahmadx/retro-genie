// Tile format: 8 × 8 pixels of 2-bit shades, stored as 16 bytes in linear row-major
// order (design "Tile format (R3)"). Linear, not planar, so camera and asset tools can
// write it easily. Spec: console-runtime, task 6.1. Requirements 3.1, 3.3.
import { LIMITS } from "./limits";

const TILE_PIXELS = LIMITS.tileSize * LIMITS.tileSize;
const SIZE_MASK = LIMITS.tileSize - 1;
const SHADE_MASK = LIMITS.shadeCount - 1;

// Pixel i sits in byte i >> 2. The first pixel of each byte is in the high 2 bits.
function shiftFor(i: number): number {
  return 6 - 2 * (i & 3);
}

// Total by design: a shade is masked to 2 bits, and a missing pixel packs as shade 0.
export function packTile(pixels: ArrayLike<number>): Uint8Array {
  const bytes = new Uint8Array(LIMITS.tileBytes);
  for (let i = 0; i < TILE_PIXELS; i++) {
    const shade = (pixels[i] ?? 0) & SHADE_MASK;
    bytes[i >> 2] = (bytes[i >> 2] ?? 0) | (shade << shiftFor(i));
  }
  return bytes;
}

// Returns a new array, so callers can change it without touching the packed bytes.
export function unpackTile(bytes: ArrayLike<number>, offset = 0): Uint8Array {
  const pixels = new Uint8Array(TILE_PIXELS);
  for (let i = 0; i < TILE_PIXELS; i++) {
    const byte = bytes[offset + (i >> 2)] ?? 0;
    pixels[i] = (byte >> shiftFor(i)) & SHADE_MASK;
  }
  return pixels;
}

// Reads one pixel straight from the bank, so the renderer never unpacks a whole tile.
export function tilePixel(bank: ArrayLike<number>, tile: number, px: number, py: number): number {
  const i = ((py & SIZE_MASK) << 3) | (px & SIZE_MASK);
  const byte = bank[tile * LIMITS.tileBytes + (i >> 2)] ?? 0;
  return (byte >> shiftFor(i)) & SHADE_MASK;
}

// Returns a new array. Tools and tests use these; the renderer flips by index arithmetic.
export function flipPixelsX(pixels: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(TILE_PIXELS);
  for (let py = 0; py < LIMITS.tileSize; py++) {
    for (let px = 0; px < LIMITS.tileSize; px++) {
      const src = (py << 3) | (SIZE_MASK - px);
      out[(py << 3) | px] = (pixels[src] ?? 0) & SHADE_MASK;
    }
  }
  return out;
}

export function flipPixelsY(pixels: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(TILE_PIXELS);
  for (let py = 0; py < LIMITS.tileSize; py++) {
    for (let px = 0; px < LIMITS.tileSize; px++) {
      const src = ((SIZE_MASK - py) << 3) | px;
      out[(py << 3) | px] = (pixels[src] ?? 0) & SHADE_MASK;
    }
  }
  return out;
}
