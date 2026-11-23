import type { ValidRecipe } from "@retrogenie/schema";

// Flood fill over a level's tiles, for the invariants of the maze genres. Hero moves are pixel
// based, so this is a tile-level check: if the fill cannot reach a thing, no player can.
type Level = ValidRecipe["levels"][number];

const key = (x: number, y: number): string => `${x},${y}`;

// The cells that a hero of one tile can walk to from the start of the level. A door is walked
// through, because a key opens it. Solid tiles stop the fill.
export function reachableCells(level: Level): ReadonlySet<string> {
  const solid = new Set(level.solidTiles);
  const tileOf = new Map(level.legend.map((entry) => [entry.ch, entry.tile]));
  const blocked = (x: number, y: number): boolean => {
    const ch = level.rows[y]?.[x];
    if (ch === undefined) return true;
    const tile = tileOf.get(ch);
    return tile === undefined || solid.has(tile);
  };
  const seen = new Set<string>();
  if (blocked(level.start.x, level.start.y)) return seen;
  const queue: [number, number][] = [[level.start.x, level.start.y]];
  seen.add(key(level.start.x, level.start.y));
  while (queue.length > 0) {
    const [x, y] = queue.shift() ?? [0, 0];
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (seen.has(key(nx, ny)) || blocked(nx, ny)) continue;
      seen.add(key(nx, ny));
      queue.push([nx, ny]);
    }
  }
  return seen;
}

// The ids of what a hero starting at the level's start cannot reach: placements of the given
// entity kinds, and areas whose id starts with "exit".
export function unreachable(recipe: ValidRecipe, level: Level, kinds: readonly string[]): string[] {
  const reach = reachableCells(level);
  const missing: string[] = [];
  for (const placement of level.placements) {
    const def = recipe.entityDefs.find((candidate) => candidate.id === placement.def);
    // Neutral coins are not pickups: the base parks a timer jar inside the wall.
    if (def === undefined || def.role !== "collectible" || !kinds.includes(def.kind)) continue;
    if (!reach.has(key(placement.x, placement.y))) missing.push(placement.id);
  }
  for (const area of level.areas) {
    if (!area.id.startsWith("exit")) continue;
    let inside = false;
    for (let y = area.y; y < area.y + area.h; y += 1) {
      for (let x = area.x; x < area.x + area.w; x += 1) inside = inside || reach.has(key(x, y));
    }
    if (!inside) missing.push(area.id);
  }
  return missing;
}
