// Text view of a framebuffer for the preview tool: one character per pixel ("full") or
// per 2 by 2 block ("half"). Shades 0 to 3 map to . - + #.
import { type Framebuffer, LIMITS } from "@retrogenie/console";

const GLYPHS = [".", "-", "+", "#"] as const;

/**
 * Renders the framebuffer as text. "half" (the default) shows the darkest shade of each
 * 2 by 2 block, so one dark pixel still appears. Every row ends with a newline.
 */
export function framebufferToAscii(fb: Framebuffer, mode: "half" | "full" = "half"): string {
  const width = LIMITS.screenWidth;
  const height = LIMITS.screenHeight;
  const block = mode === "half" ? 2 : 1;
  const rows: string[] = [];
  for (let y = 0; y < height; y += block) {
    let row = "";
    for (let x = 0; x < width; x += block) {
      let darkest = 0;
      for (let dy = 0; dy < block; dy++) {
        for (let dx = 0; dx < block; dx++) {
          darkest = Math.max(darkest, fb[(y + dy) * width + x + dx] ?? 0);
        }
      }
      row += GLYPHS[darkest & 3];
    }
    rows.push(`${row}\n`);
  }
  return rows.join("");
}
