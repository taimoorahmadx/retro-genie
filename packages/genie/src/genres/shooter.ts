import type { Recipe, ValidRecipe } from "@retrogenie/schema";
import {
  artOps,
  counterLabelOp,
  extrasOps,
  fitText,
  goalOps,
  scaleBehavior,
  scaleFrames,
  skinOps,
  titleOp,
} from "./common";
import type { GenreDef, GenreInput } from "./types";

// Shooter (base: the shoot-bats pattern). The hero stands on the ground and B fires along the
// floor. Bad things march in from the right edge, and every one that a shot hits scores 1. A
// potion drifts down now and then and gives a health point back.
//
// The pattern is a small mechanic demo, so this genre rebuilds the level and the entity list
// around its pieces: the hero, the shot, the bat art slot and the two tiles stay.
//
// Tuning (normal pace, health 4, goal 15). The engine fires one shot per B press, never on hold,
// so the numbers assume a player who taps B about 3 times a second:
// - the hero walks 1 px a frame, a shot flies 2.25 px a frame for 70 frames (157 px, the room
//   is 160 px wide), and the shot cooldown is 15 frames;
// - a walker at 0.31 px a frame needs about 7 s to reach a hero at the left edge, a diver at 0.2
//   px a frame about 10 s;
// - bad things arrive about every 4 s, so a player who keeps tapping wins in about 70 s.

const LEVEL_ID = "level_1";
const WIDTH = 20;
const HEIGHT = 18;
const GROUND = 15; // the row the hero stands on
const HINT = "B to shoot!";
const HIT_RULE = "shot_hits";
const FIRST_SPAWN_MIN = 90;
const MAX_ALIVE = 6;
const BOLT_FRAMES = 70;
const BOLT_SPEED = 576;
const HEALTH = { calm: 5, normal: 4, wild: 3 } as const;
// Variants change when the first wave comes and where the hero stands, never the room.
const HERO_X = [1, 9, 4] as const;
const FIRST_WAVE = [90, 120, 150] as const;

const rows = (): string[] => {
  const sky = ".".repeat(WIDTH);
  const floor = "#".repeat(WIDTH);
  return Array.from({ length: HEIGHT }, (_, row) => (row >= HEIGHT - 2 ? floor : sky));
};

const set = (path: readonly (string | number)[], value: unknown): unknown => ({
  type: "set",
  path,
  value,
});

const enemy = (id: string, behaviors: readonly unknown[]): unknown => ({
  id,
  kind: "enemy",
  role: "hazard",
  size: 8,
  artSlot: "bat_art",
  gravity: false,
  health: 1,
  damage: 1,
  reward: null,
  behaviors,
});

const spawner = (
  id: string,
  def: string,
  startFrames: number,
  everyFrames: number,
  x: number,
  y: number,
  spreadX: number,
  maxAlive: number,
): unknown => ({ id, def, startFrames, everyFrames, x, y, spreadX, maxAlive });

const touch = (a: unknown, b: unknown): unknown => ({ type: "touch", a, b });
const sound = (slot: string): unknown => ({ type: "play_sound", slot });
const destroyEvent = { type: "destroy", target: { ref: "event_entity" } };

function build(input: GenreInput): readonly unknown[] {
  const { form, art, setting, base, variant } = input;
  const pace = form.pace;
  // The same scaling that paceOps uses for the other genres.
  const scaled = (behavior: Parameters<typeof scaleBehavior>[0]): unknown =>
    scaleBehavior(behavior, pace);
  const every = (frames: number): number => scaleFrames(frames, pace);
  const firstWave = FIRST_WAVE[variant % FIRST_WAVE.length] ?? FIRST_SPAWN_MIN;

  const ops: unknown[] = [
    ...artOps(SHOOTER, art),
    ...skinOps(setting),
    titleOp(form.title),
    ...counterLabelOp(base, form.counterLabel),
    ...goalOps(base, form),
    ...extrasOps(base, form.extras),
  ];

  // The player.
  ops.push(
    set(["player", "health"], HEALTH[pace]),
    set(["player", "projectileSpeed"], BOLT_SPEED),
    set(["entityDefs", "bolt", "behaviors"], [{ type: "lifetime", frames: BOLT_FRAMES }]),
  );

  // Out with the pattern's bats and the rule that scored them, in with the waves.
  for (const placement of base.levels[0]?.placements ?? []) {
    ops.push({ type: "remove", path: ["levels", LEVEL_ID, "placements"], id: placement.id });
  }
  ops.push({ type: "remove", path: ["rules"], id: "bat_down" });
  ops.push({ type: "remove", path: ["entityDefs"], id: "bat" });
  ops.push(
    {
      type: "add",
      path: ["entityDefs"],
      entry: enemy("bad_walk", [scaled({ type: "drift", vx: -80, vy: 0 })]),
    },
    {
      type: "add",
      path: ["entityDefs"],
      entry: enemy("bad_fast", [scaled({ type: "drift", vx: -130, vy: 0 })]),
    },
    {
      type: "add",
      path: ["entityDefs"],
      entry: enemy("bad_dive", [scaled({ type: "drift", vx: -66, vy: 52 })]),
    },
    {
      type: "add",
      path: ["entityDefs"],
      entry: {
        id: "potion",
        kind: "item",
        role: "collectible",
        size: 8,
        artSlot: "good_art",
        gravity: false,
        health: 1,
        damage: 0,
        reward: null,
        behaviors: [scaled({ type: "drift", vx: 0, vy: 60 }), { type: "lifetime", frames: 420 }],
      },
    },
  );

  // The room: the whole 20 by 18 screen, with a floor two tiles deep.
  ops.push(
    set(["levels", LEVEL_ID, "width"], WIDTH),
    set(["levels", LEVEL_ID, "height"], HEIGHT),
    set(["levels", LEVEL_ID, "rows"], rows()),
    set(["levels", LEVEL_ID, "start"], { x: HERO_X[variant % HERO_X.length] ?? 1, y: GROUND }),
  );
  const edge = WIDTH - 1;
  const spawners: unknown[] = [
    spawner("wave_a", "bad_walk", firstWave, every(480), edge, GROUND, 0, 3),
    spawner("wave_b", "bad_fast", 1200, every(820), edge, GROUND, 0, 2),
    spawner("wave_c", "bad_dive", 720, every(1020), edge, 10, 0, 2),
    spawner("potions", "potion", 700, every(900), 2, 0, 15, 1),
  ];
  for (const entry of spawners) {
    ops.push({ type: "add", path: ["levels", LEVEL_ID, "spawners"], entry });
  }

  // Sounds, and the rules that use them.
  const sounds: readonly [string, string][] = [
    ["shoot_snd", "laser"],
    ["hit_snd", "explosion"],
    ["hurt_snd", "hit"],
    ["potion_snd", "power_up"],
  ];
  for (const [id, preset] of sounds) {
    ops.push({ type: "add", path: ["audioSlots"], entry: { id, asset: null, preset } });
  }
  const rules: unknown[] = [
    {
      id: "story_1",
      trigger: { type: "game_start" },
      condition: null,
      actions: [{ type: "show_text", text: fitText(HINT) }],
    },
    {
      id: "shoot_sound",
      trigger: { type: "button_pressed", button: "b" },
      condition: null,
      actions: [sound("shoot_snd")],
    },
    {
      id: HIT_RULE,
      trigger: touch({ match: "def", def: "bolt" }, { match: "kind", kind: "enemy" }),
      condition: null,
      actions: [
        { type: "add_counter", counter: "score", amount: 1 },
        sound("hit_snd"),
        destroyEvent,
      ],
    },
    {
      id: "hero_hurt",
      trigger: touch({ match: "player" }, { match: "kind", kind: "enemy" }),
      condition: null,
      actions: [sound("hurt_snd"), destroyEvent],
    },
    {
      id: "potion_up",
      trigger: touch({ match: "player" }, { match: "def", def: "potion" }),
      condition: null,
      actions: [
        { type: "change_health", target: { ref: "player" }, amount: 1 },
        sound("potion_snd"),
        destroyEvent,
      ],
    },
  ];
  for (const entry of rules) ops.push({ type: "add", path: ["rules"], entry });
  return ops;
}

// A copy of the pattern with one more art slot, for the potion. It points at a tile that the
// level uses, so it stays valid whatever the swap does to the other slots.
function prepare(base: Recipe): Recipe {
  const copy = structuredClone(base);
  copy.artSlots.push({ id: "good_art", frames: [["floor_tile"]] });
  return copy;
}

type Rule = ValidRecipe["rules"][number];

const touchesShotAndEnemy = (rule: Rule, projectileDef: string, recipe: ValidRecipe): boolean => {
  if (rule.trigger.type !== "touch") return false;
  const isShot = (side: {
    readonly match: string;
    readonly def?: string;
    readonly kind?: string;
  }) =>
    (side.match === "def" && side.def === projectileDef) ||
    (side.match === "kind" && side.kind === "projectile");
  const isEnemy = (side: {
    readonly match: string;
    readonly def?: string;
    readonly kind?: string;
  }) =>
    (side.match === "kind" && side.kind === "enemy") ||
    (side.match === "def" &&
      recipe.entityDefs.some((def) => def.id === side.def && def.kind === "enemy"));
  const { a, b } = rule.trigger;
  const paired = (isShot(a) && isEnemy(b)) || (isShot(b) && isEnemy(a));
  return (
    paired &&
    rule.actions.some((action) => action.type === "add_counter") &&
    rule.actions.some((action) => action.type === "destroy")
  );
};

function invariants(recipe: ValidRecipe): string | null {
  if (!recipe.player.abilities.includes("shoot")) return "the hero cannot shoot";
  const projectile = recipe.entityDefs.find((def) => def.id === recipe.player.projectileDef);
  if (projectile === undefined || projectile.kind !== "projectile" || projectile.size !== 8) {
    return "the shot is not an 8 px projectile";
  }
  if (!recipe.rules.some((rule) => touchesShotAndEnemy(rule, projectile.id, recipe))) {
    return "a shot does not score when it hits a bad thing";
  }
  if (recipe.player.health < 3 || recipe.player.health > 5) return "the hero health is off";
  if (!recipe.loseGoals.some((goal) => goal.type === "health_zero")) return "no way to lose";
  let enemySpawners = 0;
  for (const level of recipe.levels) {
    for (const entry of level.spawners) {
      if (entry.maxAlive > MAX_ALIVE) return `spawner ${entry.id} allows too many things`;
      if (entry.x < 0 || entry.x + entry.spreadX > level.width - 1) {
        return `spawner ${entry.id} is outside the level`;
      }
      const def = recipe.entityDefs.find((candidate) => candidate.id === entry.def);
      if (def?.kind === "enemy") {
        enemySpawners += 1;
        if (entry.startFrames < FIRST_SPAWN_MIN) return `spawner ${entry.id} starts too early`;
      }
    }
  }
  return enemySpawners === 0 ? "no bad things come in waves" : null;
}

export const SHOOTER: GenreDef = {
  id: "shooter",
  baseTemplateId: "shoot-bats",
  slots: {
    hero: { artSlots: ["hero_art"], sizes: [8, 16], roles: ["hero"], fallback: "cat.hero" },
    good: { artSlots: ["good_art"], sizes: [8, 16], roles: ["pickup"], fallback: "potion.phase" },
    bad: { artSlots: ["bat_art"], sizes: [8, 16], roles: ["enemy"], fallback: "wisp.glow" },
    shot: {
      artSlots: ["bolt_art"],
      sizes: [8],
      roles: ["projectile"],
      fallback: "candle.flame",
    },
  },
  tileRoles: { floor_tile: "sky", wall_tile: "wall" },
  variants: FIRST_WAVE.length,
  controlsHint: HINT,
  prepare,
  build,
  invariants,
};
