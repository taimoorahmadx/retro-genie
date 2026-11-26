import type { ValidRecipe } from "@retrogenie/schema";
import { ARENA_HEIGHT, ARENA_LEVEL_ID, ARENA_TOP, ARENA_WIDTH, arenaRows } from "./arena";
import {
  artOps,
  counterLabelOp,
  extrasOps,
  fitText,
  goalOps,
  scaleBy,
  scaleFrames,
  skinOps,
  titleOp,
} from "./common";
import type { GenreDef, GenreInput } from "./types";

// Race (base: the rival-race pattern, which the genie catalog has and the cat-pizza-race file does
// not). The hero and a rival chase the same pickups round an open room. Each grabs one and scores.
// The first to the goal count wins, so the lose goal is the rival reaching that count.
//
// Tuning, measured with the engine and a hero that always walks to the nearest pickup (goal 15):
// the hero walks 1 px a frame and the rival seeks at 0.77 px a frame at normal pace. The hero wins
// about 11 races in 12 when calm (rival 0.57), 11 in 12 at normal pace, and 2 in 12 when wild
// (rival 1.0 px a frame). A hero who stands still loses.
const HINT = "Grab them first!";
const RIVAL_SPEED = 196;
const PICKUP_FIRST = 30;
const PICKUP_EVERY = 90;
const PICKUP_MAX = 4;
const LAYOUTS = [
  { hero: { x: 3, y: 14 }, rival: { x: 16, y: 5 } },
  { hero: { x: 16, y: 14 }, rival: { x: 3, y: 5 } },
] as const;

const set = (path: readonly (string | number)[], value: unknown): unknown => ({
  type: "set",
  path,
  value,
});

function build(input: GenreInput): readonly unknown[] {
  const { form, setting, base, variant } = input;
  const layout = LAYOUTS[variant % LAYOUTS.length] ?? LAYOUTS[0];
  const ops: unknown[] = [
    ...artOps(RACE, input.art),
    ...skinOps(setting),
    titleOp(form.title),
    ...counterLabelOp(base, form.counterLabel),
    ...extrasOps(base, form.extras),
    ...goalOps(base, form),
  ];
  // The rival is not a hazard, so the shared pace pass would skip it. Its speed follows the pace.
  ops.push(
    set(
      ["entityDefs", "rival_cat", "behaviors"],
      [
        {
          type: "seek",
          target: { match: "kind", kind: "coin" },
          speed: scaleBy(RIVAL_SPEED, form.pace),
        },
      ],
    ),
    set(["loseGoals"], [{ type: "reach_counter", counter: "rival", value: form.goalCount }]),
  );
  // Out with the pattern's rules that win and lose by counter, because the goals do it now.
  ops.push({ type: "remove", path: ["rules"], id: "i_win" });
  ops.push({ type: "remove", path: ["rules"], id: "rival_wins" });
  for (const placement of base.levels[0]?.placements ?? []) {
    ops.push({ type: "remove", path: ["levels", ARENA_LEVEL_ID, "placements"], id: placement.id });
  }
  ops.push(
    set(["levels", ARENA_LEVEL_ID, "width"], ARENA_WIDTH),
    set(["levels", ARENA_LEVEL_ID, "height"], ARENA_HEIGHT),
    set(["levels", ARENA_LEVEL_ID, "rows"], arenaRows()),
    set(["levels", ARENA_LEVEL_ID, "start"], layout.hero),
    {
      type: "add",
      path: ["levels", ARENA_LEVEL_ID, "placements"],
      entry: { id: "rival_a", def: "rival_cat", ...layout.rival },
    },
  );
  const every = scaleFrames(PICKUP_EVERY, form.pace);
  for (const spawner of base.levels[0]?.spawners ?? []) {
    ops.push({ type: "remove", path: ["levels", ARENA_LEVEL_ID, "spawners"], id: spawner.id });
  }
  const lane = (id: string, y: number): unknown => ({
    id,
    def: "pizza",
    startFrames: PICKUP_FIRST,
    everyFrames: every * 2,
    x: 3,
    y,
    spreadX: 14,
    maxAlive: PICKUP_MAX / 2,
  });
  ops.push(
    { type: "add", path: ["levels", ARENA_LEVEL_ID, "spawners"], entry: lane("lane_top", 6) },
    { type: "add", path: ["levels", ARENA_LEVEL_ID, "spawners"], entry: lane("lane_low", 12) },
    {
      type: "add",
      path: ["rules"],
      entry: {
        id: "intro",
        trigger: { type: "game_start" },
        condition: null,
        actions: [{ type: "show_text", text: fitText(HINT) }],
      },
    },
  );
  return ops;
}

function invariants(recipe: ValidRecipe): string | null {
  if (recipe.player.control !== "four_way") return "the hero does not steer in four directions";
  const me = recipe.counters[0];
  const rival = recipe.counters[1];
  if (me === undefined || rival === undefined) return "the race needs two counters";
  const win = recipe.winGoals.find((goal) => goal.type === "reach_counter");
  const lose = recipe.loseGoals.find((goal) => goal.type === "reach_counter");
  if (win?.type !== "reach_counter" || win.counter !== me.id) return "the hero has no goal count";
  if (lose?.type !== "reach_counter" || lose.counter !== rival.id)
    return "the rival has no goal count";
  if (win.value !== lose.value) return "the two goal counts differ";
  const rules = recipe.rules.filter((rule) => rule.actions.some((a) => a.type === "win"));
  if (rules.length > 0) return "a rule wins the game by itself";
  const chaser = recipe.entityDefs.find((def) => def.behaviors.some((b) => b.type === "seek"));
  if (chaser === undefined) return "the rival does not chase";
  const seek = chaser.behaviors.find((behavior) => behavior.type === "seek");
  if (seek === undefined || seek.speed > 260) return "the rival is too fast to race";
  const pickup = recipe.entityDefs.find((def) => def.reward?.counter === me.id);
  if (pickup === undefined) return "no pickup adds to the hero's count";
  if (
    !recipe.rules.some((rule) =>
      rule.actions.some((a) => a.type === "add_counter" && a.counter === rival.id),
    )
  ) {
    return "the rival cannot score";
  }
  const level = recipe.levels[0];
  if (level === undefined || level.width !== ARENA_WIDTH || level.height !== ARENA_HEIGHT) {
    return "the room changed shape";
  }
  if (level.start.y < ARENA_TOP) return "the hero starts in the wall";
  if (level.spawners.length === 0) return "nothing to grab appears";
  return null;
}

export const RACE: GenreDef = {
  id: "race",
  baseTemplateId: "rival-race",
  slots: {
    hero: { artSlots: ["hero_art"], sizes: [8, 16], roles: ["hero"], fallback: "cat.hero" },
    good: { artSlots: ["pizza_art"], sizes: [8, 16], roles: ["pickup"], fallback: "pizza.slice" },
    bad: { artSlots: ["rival_art"], sizes: [8, 16], roles: ["enemy"], fallback: "cat.rival" },
  },
  tileRoles: { floor_tile: "sky", wall_tile: "wall" },
  variants: LAYOUTS.length,
  controlsHint: HINT,
  build,
  invariants,
};
