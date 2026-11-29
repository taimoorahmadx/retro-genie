/**
 * Scales RGBA pixels by an integer factor using nearest-neighbor k by k blocks.
 * Throws if k is not a positive integer.
 */
export function scaleRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  k: number,
): Uint8ClampedArray {
  if (!Number.isInteger(k) || k < 1) {
    throw new RangeError(`Scale must be a positive integer, got ${k}.`);
  }
  const outWidth = width * k;
  const out = new Uint8ClampedArray(outWidth * height * k * 4);
  for (let y = 0; y < height * k; y++) {
    const srcRow = Math.floor(y / k) * width;
    for (let x = 0; x < outWidth; x++) {
      const from = (srcRow + Math.floor(x / k)) * 4;
      const to = (y * outWidth + x) * 4;
      for (let c = 0; c < 4; c++) {
        out[to + c] = rgba[from + c] ?? 0;
      }
    }
  }
  return out;
}
