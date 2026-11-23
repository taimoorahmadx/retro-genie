// The room of the dodger and the race: the whole 20 by 18 screen, a wall around it, and three wall
// rows on top where the HUD sits. The legend of both bases already maps "." to floor_tile and "#"
// to wall_tile.
export const ARENA_WIDTH = 20;
export const ARENA_HEIGHT = 18;
export const ARENA_TOP = 3; // first floor row
export const ARENA_LEVEL_ID = "level_1";

export function arenaRows(): string[] {
  return Array.from({ length: ARENA_HEIGHT }, (_, y) => {
    if (y < ARENA_TOP || y === ARENA_HEIGHT - 1) return "#".repeat(ARENA_WIDTH);
    return `#${".".repeat(ARENA_WIDTH - 2)}#`;
  });
}
