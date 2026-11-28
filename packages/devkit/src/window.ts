import { hudTile, LIMITS, withHudText } from "@retrogenie/console";

/** Tile-grid rectangle on the 20x18 HUD layer. */
export interface WindowRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** Nine 8x8 tile grids (top-left, top, top-right, left, fill, right, bottom-left, bottom, bottom-right). */
export const windowTileGrids: readonly (readonly string[])[] = [
  ["00000000", "03333333", "03111111", "03100000", "03100000", "03100000", "03100000", "03100000"],
  ["00000000", "33333333", "11111111", "00000000", "00000000", "00000000", "00000000", "00000000"],
  ["00000000", "33333330", "11111130", "00000130", "00000130", "00000130", "00000130", "00000130"],
  ["03100000", "03100000", "03100000", "03100000", "03100000", "03100000", "03100000", "03100000"],
  ["00000000", "00000000", "00000000", "00000000", "00000000", "00000000", "00000000", "00000000"],
  ["00000130", "00000130", "00000130", "00000130", "00000130", "00000130", "00000130", "00000130"],
  ["03100000", "03100000", "03100000", "03100000", "03100000", "03111111", "03333333", "00000000"],
  ["00000000", "00000000", "00000000", "00000000", "00000000", "11111111", "33333333", "00000000"],
  ["00000130", "00000130", "00000130", "00000130", "00000130", "11111130", "33333330", "00000000"],
];

function frameSlot(index: number, length: number): number {
  if (index === 0) return 0;
  if (index === length - 1) return 2;
  return 1;
}

/** Returns a copy of `hud` with a 9-slice window frame drawn at `rect`, clipped to the 20x18 screen. */
export function drawWindow(
  hud: Uint16Array,
  rect: WindowRect,
  tileBase: number,
): Uint16Array<ArrayBuffer> {
  const out = new Uint16Array(hud);
  if (rect.w <= 0 || rect.h <= 0) {
    return out;
  }

  for (let row = 0; row < rect.h; row++) {
    const gy = rect.y + row;
    if (gy < 0 || gy >= LIMITS.screenTilesY) continue;
    const rowSlot = frameSlot(row, rect.h);

    for (let col = 0; col < rect.w; col++) {
      const gx = rect.x + col;
      if (gx < 0 || gx >= LIMITS.screenTilesX) continue;
      const tileOffset = rowSlot * 3 + frameSlot(col, rect.w);
      out[gy * LIMITS.screenTilesX + gx] = hudTile(tileBase + tileOffset);
    }
  }

  return out;
}

function wrapParagraph(paragraph: string, cols: number): string[] {
  const words = paragraph.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return [];
  }

  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > cols) {
      if (current.length > 0) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += cols) {
        const chunk = word.slice(i, i + cols);
        if (chunk.length === cols) {
          lines.push(chunk);
        } else {
          current = chunk;
        }
      }
      continue;
    }

    if (current.length === 0) {
      current = word;
    } else if (current.length + 1 + word.length <= cols) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current.length > 0) {
    lines.push(current);
  }
  return lines;
}

/** Pure word-wrapping and pagination into pages of `rows` lines of width `cols`. */
export function pageText(text: string, cols: number, rows: number): readonly (readonly string[])[] {
  if (cols <= 0 || rows <= 0 || text.trim().length === 0) {
    return [[]];
  }

  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    lines.push(...wrapParagraph(paragraph, cols));
  }

  if (lines.length === 0) {
    return [[]];
  }

  const pages: string[][] = [];
  for (let i = 0; i < lines.length; i += rows) {
    pages.push(lines.slice(i, i + rows));
  }
  return pages;
}

/** Draws a window frame and the requested `page` (clamped to the last page) of wrapped `text`. */
export function drawDialogue(
  hud: Uint16Array,
  rect: WindowRect,
  tileBase: number,
  text: string,
  page: number,
): Uint16Array<ArrayBuffer> {
  let out = drawWindow(hud, rect, tileBase);
  const innerCols = rect.w - 2;
  const innerRows = rect.h - 2;
  if (innerCols <= 0 || innerRows <= 0) {
    return out;
  }

  const pages = pageText(text, innerCols, innerRows);
  const clamped = Math.max(0, Math.min(Math.floor(page), pages.length - 1));
  const lines = pages[clamped] ?? [];
  for (let i = 0; i < lines.length; i++) {
    out = withHudText(out, rect.x + 1, rect.y + 1 + i, lines[i] ?? "");
  }
  return out;
}
