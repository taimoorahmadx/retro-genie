import type { ValidRecipe } from "@retrogenie/schema";
import type { GameTexts } from "./common";
import { scaleBehavior } from "./common";
import { reachableCells, unreachable } from "./grid";
import { checkShape, reskinOps, type Shape } from "./reskin";
import type { GenreDef, GenreInput } from "./types";

// Maze chase (base: candy-muncher). The hero eats every sweet in five mazes while chasers hunt it.
// The mazes, the controls, the counters and the collect-all goal are the base's. The hero stays
// 8 px: the base's corridors are two tiles wide and nothing in the engine nudges a 16 px hero
// round a corner, so a bigger hero could not turn. The power candy keeps its own art.
const HINT = "Munch them all!";
const HERO_SIZE = 8;
const SHAPE: Shape = {
  control: "four_way",
  levels: ["candy_1", "candy_2", "candy_3", "candy_4", "candy_5"].map((id) => ({
    id,
    width: 20,
    height: 18,
  })),
  defs: {
    candy: { kind: "coin", role: "collectible" },
    sweet_jar: { kind: "coin", role: "neutral" },
    power_candy: { kind: "item", role: "neutral" },
    ghost_slow: { kind: "ghost", role: "neutral" },
    ghost_mid: { kind: "ghost", role: "neutral" },
    ghost_fast: { kind: "ghost", role: "neutral" },
    wisp: { kind: "ghost", role: "neutral" },
  },
};
const TEXTS: GameTexts = {
  start: HINT,
  byRule: {
    story_2: "Two chasers hunt you.",
    story_3: "Glow = chaser snack!",
    story_4: "Faster chasers now...",
    story_5: "Last maze. Be brave!",
    ghost_eaten: "Chomp! +5",
    power_bite: "Bite the chasers!",
    power_fade: "Power fades...",
  },
  other: "Good luck!",
};

// Chasers are neutral in this base, so the shared pace pass skips them. Their speed follows the pace.
function chaserPaceOps(input: GenreInput): unknown[] {
  if (input.form.pace === "normal") return [];
  const ops: unknown[] = [];
  for (const def of input.base.entityDefs) {
    if (def.kind !== "ghost" || def.behaviors.length === 0) continue;
    ops.push({
      type: "set",
      path: ["entityDefs", def.id, "behaviors"],
      value: def.behaviors.map((behavior) => scaleBehavior(behavior, input.form.pace)),
    });
  }
  return ops;
}

function build(input: GenreInput): readonly unknown[] {
  return [...reskinOps(MAZE_CHASE, input, TEXTS, [{}]), ...chaserPaceOps(input)];
}

function invariants(recipe: ValidRecipe): string | null {
  const shape = checkShape(recipe, SHAPE);
  if (shape !== null) return shape;
  if (recipe.player.size !== HERO_SIZE) return "the hero does not fit the corridors";
  if (recipe.player.walkSpeed <= 0) return "the hero cannot walk";
  if (!recipe.winGoals.some((goal) => goal.type === "collect_all")) return "no collect-all goal";
  for (const level of recipe.levels) {
    const missing = unreachable(recipe, level, ["coin"]);
    if (missing.length > 0) return `${missing[0]} cannot be reached in ${level.id}`;
    if (reachableCells(level).size === 0) return `the hero starts in a wall in ${level.id}`;
  }
  return null;
}

export const MAZE_CHASE: GenreDef = {
  id: "maze_chase",
  baseTemplateId: "candy-muncher",
  slots: {
    hero: { artSlots: ["muncher_art"], sizes: [8], roles: ["hero"], fallback: "cat.hero" },
    good: { artSlots: ["candy_art"], sizes: [8], roles: ["pickup"], fallback: "candy.pellet" },
    bad: { artSlots: ["ghost_art"], sizes: [16, 8], roles: ["enemy"], fallback: "ghost.chaser" },
  },
  tileRoles: { fl: "sky", fl2: "sky", fl3: "sky", wl: "wall", wt: "wall", wd: "wall" },
  variants: 1,
  controlsHint: HINT,
  build,
  invariants,
};
