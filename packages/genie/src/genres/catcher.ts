import type { ValidRecipe } from "@retrogenie/schema";
import {
  artOps,
  counterLabelOp,
  extrasOps,
  type GameTexts,
  goalOps,
  paceOps,
  skinOps,
  textOps,
  titleOp,
} from "./common";
import { withNoun } from "./noun-text";
import type { GenreDef, GenreInput } from "./types";

// Catcher (base: pumpkin-patch). Things fall, the hero slides left and right to catch the good
// ones and dodge the bad ones. The levels, the controls and the fall speeds are the base's.

const GOOD_ART = "good_art";
const GOLDEN_ART = "golden_art";
const START_X = [9, 4, 14] as const;
const GOOD_START_FRAMES = [20, 45, 70] as const;
const GOOD_FALLBACK = "pumpkin.good";
const CATCHER_HINT = "Slide to catch!";

const texts = (input: GenreInput): GameTexts => ({
  start: CATCHER_HINT,
  byRule: {
    hint_rotten: withNoun("Dodge the ", input.form.bad, "!", "Dodge the bad ones!"),
    hint_golden: "Some are worth +5!",
    hint_faster: "Speeding up!",
    lose_patch: "Oh no! Try again!",
    win_patch: "You did it!",
  },
  other: "Good luck!",
});

function build(input: GenreInput): readonly unknown[] {
  const { form, art, setting, base, variant } = input;
  const level = base.levels[0];
  const ops: unknown[] = [];
  // The golden ones keep their own art when the good thing is still the base's pumpkin, so they
  // still look special.
  for (const op of artOps(CATCHER, art)) {
    const slot = (op as { slot?: unknown }).slot;
    if (slot === GOLDEN_ART && art.good === GOOD_FALLBACK) continue;
    ops.push(op);
  }
  ops.push(...skinOps(setting), titleOp(form.title), ...counterLabelOp(base, form.counterLabel));
  ops.push(...paceOps(base, form.pace), ...extrasOps(base, form.extras), ...goalOps(base, form));
  ops.push(...textOps(base, texts(input)));
  if (level !== undefined) {
    const x = START_X[variant % START_X.length] ?? START_X[0];
    ops.push({ type: "set", path: ["levels", level.id, "start"], value: { ...level.start, x } });
    const spawner = level.spawners.find((candidate) => candidate.def === "good_1");
    if (spawner !== undefined) {
      const startFrames = GOOD_START_FRAMES[variant % GOOD_START_FRAMES.length] ?? 20;
      ops.push({
        type: "set",
        path: ["levels", level.id, "spawners", spawner.id, "startFrames"],
        value: startFrames,
      });
    }
  }
  return ops;
}

function invariants(recipe: ValidRecipe): string | null {
  if (recipe.player.walkSpeed <= 0) return "the catcher cannot walk";
  for (const def of recipe.entityDefs) {
    const drift = def.behaviors.find((behavior) => behavior.type === "drift");
    if (drift === undefined) return `${def.id} does not fall`;
    if (drift.vy <= 0 || Math.abs(drift.vx) > drift.vy) return `${def.id} does not fall down`;
  }
  for (const level of recipe.levels) {
    for (const spawner of level.spawners) {
      if (spawner.x < 0 || spawner.x + spawner.spreadX > level.width - 1) {
        return `spawner ${spawner.id} drops things outside the level`;
      }
    }
  }
  return null;
}

export const CATCHER: GenreDef = {
  id: "catcher",
  baseTemplateId: "pumpkin-patch",
  slots: {
    hero: { artSlots: ["kid_art"], sizes: [16, 8], roles: ["hero"], fallback: "hero.pumpkin_kid" },
    good: {
      artSlots: [GOOD_ART, GOLDEN_ART],
      sizes: [8, 16],
      roles: ["pickup"],
      fallback: GOOD_FALLBACK,
    },
    bad: { artSlots: ["rotten_art"], sizes: [8, 16], roles: ["enemy"], fallback: "pumpkin.rotten" },
  },
  tileRoles: { sky: "sky", grs: "ground", drt: "wall" },
  variants: START_X.length,
  controlsHint: CATCHER_HINT,
  build,
  invariants,
};
