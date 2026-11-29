// The console is drawn at one design size and scaled as a whole, so a short or narrow window
// shrinks it with its proportions instead of pushing Select and Start out of the body.
export const CONSOLE_WIDTH = 420;
export const CONSOLE_HEIGHT = 720;
// Toolbar, key guide, and gaps around the console.
export const CHROME_HEIGHT = 100;
const MIN_SCALE = 0.3;

/** Scale factor (at most 1, at least 0.3) that fits the console and its chrome in the window. */
export function fitScale(viewportWidth: number, viewportHeight: number): number {
  const byWidth = viewportWidth / CONSOLE_WIDTH;
  const byHeight = (viewportHeight - CHROME_HEIGHT) / CONSOLE_HEIGHT;
  const scale = Math.min(1, byWidth, byHeight);
  return Number.isFinite(scale) ? Math.max(MIN_SCALE, scale) : MIN_SCALE;
}
