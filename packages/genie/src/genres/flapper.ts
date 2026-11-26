import type { ValidRecipe } from "@retrogenie/schema";
import type { GameTexts } from "./common";
import { checkShape, reskinOps, type Shape } from "./reskin";
import type { GenreDef, GenreInput } from "./types";

// Flapper (base: ghost-flap). The hero flies forward by itself and A flaps against gravity. The
// level, the controls and the goal are the base's.

const HINT = "Tap A to flap!";

const SHAPE: Shape = {
  control: "flap",
  levels: [{ id: "night_1", width: 80, height: 18 }],
  defs: {
    candle: { kind: "coin", role: "collectible" },
    bat: { kind: "enemy", role: "hazard" },
    bat_late: { kind: "enemy", role: "hazard" },
  },
};

const TEXTS: GameTexts = {
  start: HINT,
  byRule: {
    more_bats: "Getting tougher!",
    bat_swarm: "Hold on!",
    win_ghost: "You are free!",
  },
  other: "Good luck!",
};

const STARTS = [{}, { y: 7 }] as const;

function build(input: GenreInput): readonly unknown[] {
  return reskinOps(FLAPPER, input, TEXTS, STARTS);
}

function invariants(recipe: ValidRecipe): string | null {
  if (recipe.player.flapStrength <= 0) return "the hero cannot flap";
  return checkShape(recipe, SHAPE);
}

export const FLAPPER: GenreDef = {
  id: "flapper",
  baseTemplateId: "ghost-flap",
  slots: {
    hero: { artSlots: ["ghost_art"], sizes: [16, 8], roles: ["hero"], fallback: "hero.flap_ghost" },
    good: { artSlots: ["candle_art"], sizes: [8, 16], roles: ["pickup"], fallback: "candle.flame" },
    bad: { artSlots: ["bat_art"], sizes: [16, 8], roles: ["enemy"], fallback: "bat.flap" },
  },
  tileRoles: {
    sky: "sky",
    ground_a: "ground",
    ground_b: "ground",
    ground_fill: "wall",
    ceiling: "wall",
  },
  variants: STARTS.length,
  controlsHint: HINT,
  build,
  invariants,
};
