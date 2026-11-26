import type { Recipe, ValidRecipe } from "@retrogenie/schema";
import { ARENA_HEIGHT, ARENA_LEVEL_ID, ARENA_TOP, ARENA_WIDTH, arenaRows } from "./arena";
import {
  artOps,
  counterLabelOp,
  extrasOps,
  fitText,
  scaleBehavior,
  scaleFrames,
  skinOps,
  titleOp,
} from "./common";
import type { GenreDef, GenreInput } from "./types";

// Dodger (base: the dash-escape pattern). Bad things hunt the hero round an open room, and pickups
// pop up to grab. The hero steers in four directions. Whoever lasts SURVIVE_FRAMES wins.
//
// Tuning, measured with the engine (health 3, hurt window 60 frames): the hero walks 1 px a frame
// and the two first hunters 0.22 and 0.31 px a frame at normal pace. A third joins at 5 seconds.
// A hero who stands still loses at about 7 seconds (about 6 when wild, 9.5 when calm), and one
// who walks a square round the room wins at 10 seconds with health left.
const HINT = "Dodge and grab!";
const SURVIVE_FRAMES = 600;
const HEALTH = 3;
const SPEED_SLOW = 56;
const SPEED_FAST = 80;
const LATE_HUNTER_FRAMES = 300;
const ORB_LIFETIME = 420;
const ORB_FIRST = 60;
const ORB_EVERY = 150;
const GOOD_ART = "good_art";
// Where the hero starts and where the three hunters begin, by variant. The hunters start far away.
const LAYOUTS = [
  {
    hero: { x: 10, y: 9 },
    hunters: [
      [2, 4],
      [17, 15],
    ],
  },
  {
    hero: { x: 9, y: 10 },
    hunters: [
      [2, 15],
      [17, 4],
    ],
  },
  {
    hero: { x: 10, y: 8 },
    hunters: [
      [2, 4],
      [17, 15],
    ],
  },
] as const;

const set = (path: readonly (string | number)[], value: unknown): unknown => ({
  type: "set",
  path,
  value,
});
const hunter = (id: string, speed: number, pace: GenreInput["form"]["pace"]): unknown => ({
  id,
  kind: "ghost",
  role: "hazard",
  size: 8,
  artSlot: "ghost_art",
  gravity: false,
  health: 1,
  damage: 1,
  reward: null,
  behaviors: [scaleBehavior({ type: "seek", target: { match: "player" }, speed }, pace)],
});

function build(input: GenreInput): readonly unknown[] {
  const { form, setting, base, variant } = input;
  const pace = form.pace;
  const layout = LAYOUTS[variant % LAYOUTS.length] ?? LAYOUTS[0];
  const ops: unknown[] = [
    ...artOps(DODGER, input.art),
    ...skinOps(setting),
    titleOp(form.title),
    ...counterLabelOp(base, form.counterLabel),
    ...extrasOps(base, form.extras),
  ];
  ops.push(
    set(["player", "health"], HEALTH),
    set(["winGoals"], [{ type: "survive", frames: SURVIVE_FRAMES }]),
  );
  // The pattern's ghost gives way to two speeds of hunter and one kind of pickup.
  for (const placement of base.levels[0]?.placements ?? []) {
    ops.push({ type: "remove", path: ["levels", ARENA_LEVEL_ID, "placements"], id: placement.id });
  }
  ops.push({ type: "remove", path: ["entityDefs"], id: "ghost" });
  ops.push(
    { type: "add", path: ["entityDefs"], entry: hunter("hunter_slow", SPEED_SLOW, pace) },
    { type: "add", path: ["entityDefs"], entry: hunter("hunter_fast", SPEED_FAST, pace) },
    {
      type: "add",
      path: ["entityDefs"],
      entry: {
        id: "orb",
        kind: "coin",
        role: "collectible",
        size: 8,
        artSlot: GOOD_ART,
        gravity: false,
        health: 1,
        damage: 0,
        reward: { counter: "score", amount: 1 },
        behaviors: [{ type: "lifetime", frames: ORB_LIFETIME }],
      },
    },
  );
  ops.push(
    set(["levels", ARENA_LEVEL_ID, "width"], ARENA_WIDTH),
    set(["levels", ARENA_LEVEL_ID, "height"], ARENA_HEIGHT),
    set(["levels", ARENA_LEVEL_ID, "rows"], arenaRows()),
    set(["levels", ARENA_LEVEL_ID, "start"], layout.hero),
  );
  layout.hunters.forEach(([x, y], index) => {
    ops.push({
      type: "add",
      path: ["levels", ARENA_LEVEL_ID, "placements"],
      entry: { id: `hunter_${index}`, def: index === 1 ? "hunter_fast" : "hunter_slow", x, y },
    });
  });
  // A third hunter joins after five seconds, from the edge farthest from where the hero started.
  ops.push({
    type: "add",
    path: ["levels", ARENA_LEVEL_ID, "spawners"],
    entry: {
      id: "late_hunter",
      def: "hunter_slow",
      startFrames: LATE_HUNTER_FRAMES,
      everyFrames: 3_000,
      x: layout.hero.x < ARENA_WIDTH / 2 ? ARENA_WIDTH - 2 : 1,
      y: layout.hero.y < ARENA_HEIGHT / 2 ? ARENA_HEIGHT - 3 : ARENA_TOP,
      spreadX: 0,
      maxAlive: 1,
    },
  });
  const every = scaleFrames(ORB_EVERY, pace);
  const spawner = (id: string, y: number): unknown => ({
    id,
    def: "orb",
    startFrames: ORB_FIRST,
    everyFrames: every,
    x: 3,
    y,
    spreadX: 14,
    maxAlive: 2,
  });
  ops.push(
    { type: "add", path: ["levels", ARENA_LEVEL_ID, "spawners"], entry: spawner("orbs_top", 5) },
    { type: "add", path: ["levels", ARENA_LEVEL_ID, "spawners"], entry: spawner("orbs_low", 14) },
  );
  ops.push({
    type: "add",
    path: ["rules"],
    entry: {
      id: "story_1",
      trigger: { type: "game_start" },
      condition: null,
      actions: [{ type: "show_text", text: fitText(HINT) }],
    },
  });
  return ops;
}

// A copy of the pattern with an art slot for the pickup. It points at a tile the room uses, so it
// stays valid whatever the swap does to the other slots.
function prepare(base: Recipe): Recipe {
  const copy = structuredClone(base);
  copy.artSlots.push({ id: GOOD_ART, frames: [["floor_tile"]] });
  return copy;
}

function invariants(recipe: ValidRecipe): string | null {
  if (recipe.player.control !== "four_way") return "the hero does not steer in four directions";
  if (recipe.world.gravity !== 0) return "the room has gravity";
  const survive = recipe.winGoals.find((goal) => goal.type === "survive");
  if (survive === undefined) return "no survive goal";
  if (survive.frames < 300 || survive.frames > 1200) return "the survive time is off";
  if (recipe.player.health !== HEALTH) return "the hero health is off";
  if (!recipe.loseGoals.some((goal) => goal.type === "health_zero")) return "no way to lose";
  const hunters = recipe.entityDefs.filter((def) => def.role === "hazard");
  if (hunters.length === 0) return "nothing hunts the hero";
  for (const def of hunters) {
    const seek = def.behaviors.find((behavior) => behavior.type === "seek");
    if (seek === undefined) return `${def.id} does not hunt`;
    // Faster than 0.75 px a frame cannot be outrun by a hero at 1 px a frame in a small room.
    if (seek.speed > 192) return `${def.id} is too fast to dodge`;
  }
  const pickup = recipe.entityDefs.find(
    (def) => def.role === "collectible" && def.reward?.counter === recipe.counters[0]?.id,
  );
  if (pickup === undefined) return "no pickup adds to the score";
  const level = recipe.levels[0];
  if (level === undefined || level.width !== ARENA_WIDTH || level.height !== ARENA_HEIGHT) {
    return "the room changed shape";
  }
  if (level.start.y < ARENA_TOP) return "the hero starts in the wall";
  for (const placement of level.placements) {
    const dx = placement.x - level.start.x;
    const dy = placement.y - level.start.y;
    if (dx * dx + dy * dy < 25) return `${placement.id} starts too close to the hero`;
  }
  return null;
}

export const DODGER: GenreDef = {
  id: "dodger",
  baseTemplateId: "dash-escape",
  slots: {
    hero: { artSlots: ["hero_art"], sizes: [8, 16], roles: ["hero"], fallback: "cat.hero" },
    good: { artSlots: [GOOD_ART], sizes: [8, 16], roles: ["pickup"], fallback: "coin.spin" },
    bad: { artSlots: ["ghost_art"], sizes: [8, 16], roles: ["enemy"], fallback: "wisp.glow" },
  },
  tileRoles: { floor_tile: "sky", wall_tile: "wall" },
  variants: LAYOUTS.length,
  controlsHint: HINT,
  prepare,
  build,
  invariants,
};
