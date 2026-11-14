// The screen as shade indices, and its conversion to RGBA for the canvas.
// Spec: console-runtime, task 6.3. Requirements 2.5, 2.6, 2.7.
import { LIMITS } from "./limits";
import type { Palette } from "./palette";

/** Shade index 0 (lightest) to 3 (darkest). */
export type Shade = 0 | 1 | 2 | 3;

/** LIMITS.framebufferSize shade indices, row-major: index y * 160 + x. */
export type Framebuffer = Uint8Array;

export function createFramebuffer(): Framebuffer {
  return new Uint8Array(LIMITS.framebufferSize);
}

const SHADE_MASK = LIMITS.shadeCount - 1;

// Total by design: a value above 3 is masked to 2 bits, so a hand-made buffer
// still converts. renderScene never writes such values.
// The out buffer is optional so the web blitter can reuse one array per frame.
export function toRgba(
  fb: Framebuffer,
  palette: Palette,
  out?: Uint8ClampedArray,
): Uint8ClampedArray {
  const rgba = out ?? new Uint8ClampedArray(fb.length * 4);
  for (let i = 0; i < fb.length; i++) {
    // The mask keeps the index in 0 to 3, so the fallback never applies.
    const color = palette[(fb[i] ?? 0) & SHADE_MASK] ?? palette[0];
    const o = i * 4;
    rgba[o] = (color >> 16) & 0xff;
    rgba[o + 1] = (color >> 8) & 0xff;
    rgba[o + 2] = color & 0xff;
    rgba[o + 3] = 255;
  }
  return rgba;
}
