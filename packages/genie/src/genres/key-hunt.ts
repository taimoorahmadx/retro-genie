import type { ValidRecipe } from "@retrogenie/schema";
import type { GameTexts } from "./common";
import { reachableCells, unreachable } from "./grid";
import { checkShape, reskinOps, type Shape } from "./reskin";
import type { GenreDef, GenreInput } from "./types";

// Key hunt (base: crypt-crawler). Six floors: find the key, open the door, reach the exit, grab
// the treasure on the way. The floors, the keys, the doors and the goal are the base's, and so is
// the art of the key and the door. The treasure and the hunters take the player's nouns.
const HINT = "Find the key!";
const FLOORS = ["crypt_1", "crypt_2", "crypt_3", "crypt_4", "crypt_5", "crypt_6"];
const SHAPE: Shape = {
  control: "four_way",
  levels: FLOORS.map((id) => ({ id, width: 20, height: 18 })),
  defs: {
    wisp: { kind: "ghost", role: "hazard" },
    haunt: { kind: "ghost", role: "hazard" },
    haunt_fast: { kind: "ghost", role: "hazard" },
    key_1: { kind: "key", role: "collectible" },
    key_2: { kind: "key", role: "collectible" },
    key_3: { kind: "key", role: "collectible" },
    key_4: { kind: "key", role: "collectible" },
    key_5: { kind: "key", role: "collectible" },
    key_6: { kind: "key", role: "collectible" },
    door_1: { kind: "door", role: "solid" },
    door_2: { kind: "door", role: "solid" },
    door_3: { kind: "door", role: "solid" },
    door_4: { kind: "door", role: "solid" },
    door_5: { kind: "door", role: "solid" },
    door_6: { kind: "door", role: "solid" },
    candle: { kind: "coin", role: "collectible" },
    potion: { kind: "item", role: "neutral" },
  },
};
const OPENS = "Click! It opens.";
const TEXTS: GameTexts = {
  start: HINT,
  byRule: {
    story_2: "Roamers wander here.",
    story_3: "Hunters chase you!",
    story_4: "Sip: walk thru walls",
    story_5: "It gets tougher...",
    story_6: "Last floor. Brave!",
    open_door_1: OPENS,
    open_door_2: OPENS,
    open_door_3: OPENS,
    open_door_4: OPENS,
    open_door_5: OPENS,
    open_door_6: OPENS,
    key_chime: "Got a key!",
    potion_sip: "Phase! Walk walls!",
    phase_fade: "Phase fades...",
  },
  other: "Good luck!",
};

function build(input: GenreInput): readonly unknown[] {
  return reskinOps(KEY_HUNT, input, TEXTS, [{}]);
}

function invariants(recipe: ValidRecipe): string | null {
  const shape = checkShape(recipe, SHAPE);
  if (shape !== null) return shape;
  if (recipe.player.walkSpeed <= 0) return "the hero cannot walk";
  if (!recipe.winGoals.some((goal) => goal.type === "reach_exit")) return "no exit to reach";
  for (const level of recipe.levels) {
    const missing = unreachable(recipe, level, ["key", "coin"]);
    if (missing.length > 0) return `${missing[0]} cannot be reached in ${level.id}`;
    if (reachableCells(level).size === 0) return `the hero starts in a wall in ${level.id}`;
  }
  return null;
}

export const KEY_HUNT: GenreDef = {
  id: "key_hunt",
  baseTemplateId: "crypt-crawler",
  slots: {
    hero: { artSlots: ["crawler_art"], sizes: [8], roles: ["hero"], fallback: "hero.tiny_wizard" },
    good: { artSlots: ["candle_art"], sizes: [8], roles: ["pickup"], fallback: "candle.flame" },
    bad: { artSlots: ["haunt_art"], sizes: [16, 8], roles: ["enemy"], fallback: "ghost.chaser" },
  },
  tileRoles: {
    fl: "sky",
    fl2: "sky",
    fl3: "sky",
    wl: "wall",
    wt: "wall",
    wd: "wall",
    wf: "wall",
  },
  variants: 1,
  controlsHint: HINT,
  build,
  invariants,
};
