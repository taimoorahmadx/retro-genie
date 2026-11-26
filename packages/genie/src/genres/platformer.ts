import type { ValidRecipe } from "@retrogenie/schema";
import type { GameTexts } from "./common";
import { checkShape, reskinOps, type Shape } from "./reskin";
import type { GenreDef, GenreInput } from "./types";

// Platformer (base: haunted-forest). Five levels of running and jumping to the door. The levels,
// the controls and the goal are the base's.

const HINT = "A to jump!";

const SHAPE: Shape = {
  control: "platform",
  levels: [
    { id: "forest_1", width: 96, height: 18 },
    { id: "forest_2", width: 96, height: 18 },
    { id: "forest_3", width: 96, height: 18 },
    { id: "forest_4", width: 96, height: 18 },
    { id: "forest_5", width: 96, height: 18 },
  ],
  defs: {
    wisp: { kind: "enemy", role: "hazard" },
    gloom: { kind: "enemy", role: "hazard" },
    coin: { kind: "coin", role: "collectible" },
    feather: { kind: "item", role: "collectible" },
  },
};

const TEXTS: GameTexts = {
  start: HINT,
  byRule: {
    story_2: "Jump the pits!",
    story_3: "Faster foes ahead!",
    story_4: "Stay sharp!",
    story_5: "Almost there!",
    feather_lift: "Double jump ready!",
  },
  other: "Good luck!",
};

const STARTS = [{}, { x: 3 }] as const;

function build(input: GenreInput): readonly unknown[] {
  return reskinOps(PLATFORMER, input, TEXTS, STARTS);
}

function invariants(recipe: ValidRecipe): string | null {
  if (recipe.player.walkSpeed <= 0) return "the hero cannot walk";
  return checkShape(recipe, SHAPE);
}

export const PLATFORMER: GenreDef = {
  id: "platformer",
  baseTemplateId: "haunted-forest",
  slots: {
    hero: { artSlots: ["hero_art"], sizes: [16, 8], roles: ["hero"], fallback: "hero.forest_kid" },
    good: { artSlots: ["coin_art"], sizes: [8, 16], roles: ["pickup"], fallback: "coin.spin" },
    bad: {
      artSlots: ["wisp_art", "gloom_art"],
      sizes: [8, 16],
      roles: ["enemy"],
      fallback: "wisp.glow",
    },
  },
  tileRoles: { sky: "sky", grs: "ground", dirt: "wall", log: "platform" },
  variants: STARTS.length,
  controlsHint: HINT,
  build,
  invariants,
};
