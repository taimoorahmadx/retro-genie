import type { ValidRecipe } from "@retrogenie/schema";
import type { GameTexts } from "./common";
import { checkShape, reskinOps, type Shape } from "./reskin";
import type { GenreDef, GenreInput } from "./types";

// Runner (base: graveyard-dash). The hero runs by itself and A jumps. The level, the controls and
// the goal are the base's. The bats of the base stay bats: only the spikes take the bad noun.

const HINT = "Tap A to jump!";

const SHAPE: Shape = {
  control: "auto_run",
  levels: [{ id: "dash", width: 112, height: 18 }],
  defs: {
    spike: { kind: "enemy", role: "hazard" },
    coin: { kind: "coin", role: "collectible" },
  },
};

const TEXTS: GameTexts = {
  start: HINT,
  byRule: {
    more_spikes: "Getting harder!",
    spike_storm: "Hold on tight!",
    win_dash: "You made it!",
  },
  other: "Good luck!",
};

const STARTS = [{}, { x: 4 }] as const;

function build(input: GenreInput): readonly unknown[] {
  return reskinOps(RUNNER, input, TEXTS, STARTS);
}

function invariants(recipe: ValidRecipe): string | null {
  if (recipe.player.runSpeed <= 0) return "the hero cannot run";
  return checkShape(recipe, SHAPE);
}

export const RUNNER: GenreDef = {
  id: "runner",
  baseTemplateId: "graveyard-dash",
  slots: {
    hero: { artSlots: ["hero_art"], sizes: [16, 8], roles: ["hero"], fallback: "hero.dash_runner" },
    good: { artSlots: ["coin_art"], sizes: [8, 16], roles: ["pickup"], fallback: "coin.spin" },
    bad: { artSlots: ["spike_art"], sizes: [8, 16], roles: ["enemy"], fallback: "spikes.floor" },
  },
  tileRoles: { sky: "sky", grs: "ground", drt: "wall", stn: "wall" },
  variants: STARTS.length,
  controlsHint: HINT,
  build,
  invariants,
};
