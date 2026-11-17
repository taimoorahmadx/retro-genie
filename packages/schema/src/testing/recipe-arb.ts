// The valid-recipe generator. Every choice comes from the vocabulary lists or the compatibility
// tables, and every reference is resolved against parts already built: `pick` takes an index and
// wraps it onto a list. Nothing is filtered, so no sample is thrown away.
// Spec: game-schema-and-template-system, task 4.3. Requirements 14.1, 14.2, 14.3.
import { CELL_HOLD, CELL_REST, GLYPHS, LIMITS } from "@retrogenie/console";
import fc from "fast-check";
import { FIXED_RANGES } from "../limits";
import type { Recipe } from "../recipe";
import type { ValidRecipe } from "../validate";
import {
  ABILITIES,
  type Ability,
  ACTIONS,
  CONTROL_ABILITIES,
  CONTROL_STYLES,
  ENTITY_KINDS,
  type EntityKind,
  KIND_BEHAVIORS,
  KIND_ROLES,
  LABEL_STYLE_IDS,
  LOSE_GOALS,
  PALETTE_IDS,
  SFX_PRESET_IDS,
  TRIGGERS,
  WIN_GOALS,
} from "../vocabulary";

type Rule = Recipe["rules"][number];
type Trigger = Rule["trigger"];
type Condition = NonNullable<Rule["condition"]>;
type Action = Rule["actions"][number];
type Selector = Extract<Action, { type: "destroy" }>["target"];
type Match = Extract<Trigger, { type: "touch" }>["a"];
type Behavior = Recipe["entityDefs"][number]["behaviors"][number];
type EntityDef = Recipe["entityDefs"][number];
type WinGoal = Recipe["winGoals"][number];
type LoseGoal = Recipe["loseGoals"][number];
type Level = Recipe["levels"][number];
type Asset = Recipe["assets"][number];
type Instrument = Extract<Asset, { kind: "sfx" }>["instrument"];
type ArtSlot = Recipe["artSlots"][number];
type AudioSlot = Recipe["audioSlots"][number];
type Player = Recipe["player"];
type Counter = Recipe["counters"][number];

// Fixed pools. Names stay short so every generated id fits the id length limit.
const TEMPLATE_IDS = ["haunted-hall", "crypt-dash", "candle-chase"] as const;
const TITLES = ["Haunted Hall", "Crypt Dash", "Candle Chase"] as const;
const LABELS = ["SCORE", "HITS", "COINS", "LIVES", "TIME", "KEYS"] as const;
const TEXTS = ["Boo!", "Well done", "Try again", "Keep going"] as const;
const FLAGS = ["door_open", "boss_dead", "met_genie", "low_light"] as const;
const BUTTONS = ["right", "left", "up", "down", "a", "b", "select"] as const;
const DIRS = ["left", "right", "up", "down", "toward_player"] as const;
const AXES = ["x", "y"] as const;
const SIZES = [8, 16] as const;
const CHANNELS = [0, 1, 2, 3] as const;
const DUTIES = [0, 1, 2, 3] as const;
const ENVELOPE_DIRS = [-1, 0, 1] as const;
const NOISE_MODES = [0, 1] as const;
// Printable ASCII without the space, which the validator refuses as a tile character.
const LEGEND_CHARS = Array.from(GLYPHS.slice(1));

const pick = <T>(list: readonly T[], n: number): T => list[n % list.length] as T;
const num = (min: number, max: number) => fc.integer({ min, max });
const vel = (n: number) => (n % 4097) - 2048;
const spd = (n: number) => n % 1025;

// Raw choices. Each field is an unbounded number or boolean, which the builders map onto the
// valid range, so a shrunk counterexample is still a plain JSON-like value.
interface Mix {
  readonly idx: number;
  readonly n: number;
  readonly m: number;
  readonly s: number;
  readonly flag: boolean;
}
interface InstrumentRaw {
  readonly volume: number;
  readonly env: number;
  readonly envPeriod: number;
  readonly duty: number;
  readonly wave: readonly number[];
  readonly noise: number;
  readonly sweepDelta: number;
  readonly sweepPeriod: number;
}
interface StepRaw {
  readonly rest: boolean;
  readonly pitch: number;
  readonly frames: number;
}
interface SfxRaw {
  readonly channel: number;
  readonly instrument: InstrumentRaw;
  readonly steps: readonly StepRaw[];
}
interface TrackRaw {
  readonly instrument: InstrumentRaw;
  readonly cells: readonly Mix[];
}
interface MusicRaw {
  readonly rowFrames: number;
  readonly rows: number;
  readonly tracks: readonly [TrackRaw, TrackRaw, TrackRaw, TrackRaw];
}
interface ArtRaw {
  readonly frames: number;
  readonly pixels: readonly number[];
}
interface DefRaw {
  readonly kind: Mix;
  readonly size: number;
  readonly gravity: boolean;
  readonly health: number;
  readonly damage: number;
  readonly reward: number;
  readonly behaviors: readonly Mix[];
  readonly art: ArtRaw;
}
interface PlayerRaw {
  readonly control: number;
  readonly abilityBits: readonly boolean[];
  readonly projectileOn: boolean;
  readonly health: number;
  readonly size: number;
  readonly walk: number;
  readonly run: number;
  readonly jump: number;
  readonly flap: number;
  readonly dashSpeed: number;
  readonly dashFrames: number;
  readonly projSpeed: number;
  readonly art: ArtRaw;
}
interface CounterRaw {
  readonly label: number;
  readonly start: number;
  readonly max: number;
}
interface LevelRaw {
  readonly width: number;
  readonly height: number;
  readonly legendCount: number;
  readonly legendBase: number;
  readonly legendTiles: readonly number[];
  readonly cells: readonly number[];
  readonly start: Mix;
  readonly areas: readonly Mix[];
  readonly placements: readonly Mix[];
  readonly spawners: readonly Mix[];
  readonly solid: readonly Mix[];
}
interface RuleRaw {
  readonly trigger: Mix;
  readonly cond: Mix;
  readonly actions: readonly Mix[];
}
interface RecipeRaw {
  readonly templateIdx: number;
  readonly titleIdx: number;
  readonly gravity: number;
  readonly wrap: boolean;
  readonly paletteIdx: number;
  readonly labelIdx: number;
  readonly startBits: readonly boolean[];
  readonly counters: readonly CounterRaw[];
  readonly tiles: readonly (readonly number[])[];
  readonly sfx: readonly SfxRaw[];
  readonly music: readonly MusicRaw[];
  readonly audioSlots: readonly Mix[];
  readonly defs: readonly DefRaw[];
  readonly player: PlayerRaw;
  readonly rules: readonly RuleRaw[];
  readonly winGoals: readonly Mix[];
  readonly loseGoals: readonly Mix[];
  readonly levels: readonly LevelRaw[];
}

// The ids and kinds one recipe can refer to. Built before any part, so every reference resolves.
interface Ctx {
  readonly counters: readonly string[];
  readonly defs: readonly string[];
  readonly items: readonly string[];
  readonly audioSlots: readonly string[];
  readonly levels: readonly string[];
  readonly areas: readonly string[];
  readonly toggles: readonly Ability[];
}

// ----- raw arbitraries -----

const mix: fc.Arbitrary<Mix> = fc.record({
  idx: num(0, 4096),
  n: num(0, 4096),
  m: num(0, 4096),
  s: num(0, 4096),
  flag: fc.boolean(),
});

const instrumentRaw: fc.Arbitrary<InstrumentRaw> = fc.record({
  volume: num(0, LIMITS.volumeMax),
  env: num(0, 2),
  envPeriod: num(0, LIMITS.envelopePeriodMax),
  duty: num(0, 3),
  wave: fc.array(num(0, LIMITS.waveLevels - 1), {
    minLength: LIMITS.waveSamples,
    maxLength: LIMITS.waveSamples,
  }),
  noise: num(0, 1),
  sweepDelta: num(-LIMITS.sweepDeltaMax, LIMITS.sweepDeltaMax),
  sweepPeriod: num(0, LIMITS.sweepPeriodMax),
});

const stepRaw: fc.Arbitrary<StepRaw> = fc.record({
  rest: fc.boolean(),
  pitch: num(0, LIMITS.pitchMax),
  frames: num(1, LIMITS.sfxStepFramesMax),
});

const sfxRaw: fc.Arbitrary<SfxRaw> = fc.record({
  channel: num(0, 3),
  instrument: instrumentRaw,
  steps: fc.array(stepRaw, { minLength: 1, maxLength: 4 }),
});

const trackRaw: fc.Arbitrary<TrackRaw> = fc.record({
  instrument: instrumentRaw,
  cells: fc.array(mix, { minLength: 1, maxLength: 6 }),
});

const musicRaw: fc.Arbitrary<MusicRaw> = fc.record({
  rowFrames: num(1, 60),
  rows: num(1, 16),
  tracks: fc.tuple(trackRaw, trackRaw, trackRaw, trackRaw),
});

const artRaw: fc.Arbitrary<ArtRaw> = fc.record({
  frames: num(1, 2),
  pixels: fc.array(num(0, 99), { minLength: 8, maxLength: 8 }),
});

const defRaw: fc.Arbitrary<DefRaw> = fc.record({
  kind: mix,
  size: num(0, 1),
  gravity: fc.boolean(),
  health: num(1, 99),
  damage: num(1, 9),
  reward: num(0, 50),
  behaviors: fc.array(mix, { minLength: 0, maxLength: 3 }),
  art: artRaw,
});

const playerRaw: fc.Arbitrary<PlayerRaw> = fc.record({
  control: num(0, 3),
  abilityBits: fc.array(fc.boolean(), { minLength: ABILITIES.length, maxLength: ABILITIES.length }),
  projectileOn: fc.boolean(),
  health: num(1, 99),
  size: num(0, 1),
  walk: num(0, 1024),
  run: num(0, 1024),
  jump: num(0, 1536),
  flap: num(0, 1536),
  dashSpeed: num(0, 2048),
  dashFrames: num(1, 30),
  projSpeed: num(0, 2048),
  art: artRaw,
});

const counterRaw: fc.Arbitrary<CounterRaw> = fc.record({
  label: num(0, 4096),
  start: num(0, 999),
  max: num(1, 999_999),
});

// The tile map is at most 16 by 10, so 160 cells always cover it.
const levelRaw: fc.Arbitrary<LevelRaw> = fc.record({
  width: num(3, 16),
  height: num(2, 10),
  legendCount: num(1, 3),
  legendBase: num(0, LEGEND_CHARS.length - 1),
  legendTiles: fc.array(num(0, 4096), { minLength: 3, maxLength: 3 }),
  cells: fc.array(num(0, 4096), { minLength: 160, maxLength: 160 }),
  start: mix,
  areas: fc.array(mix, { minLength: 0, maxLength: 2 }),
  placements: fc.array(mix, { minLength: 0, maxLength: 3 }),
  spawners: fc.array(mix, { minLength: 0, maxLength: 2 }),
  solid: fc.array(mix, { minLength: 0, maxLength: 1 }),
});

const ruleRaw: fc.Arbitrary<RuleRaw> = fc.record({
  trigger: mix,
  cond: mix,
  actions: fc.array(mix, { minLength: 1, maxLength: 3 }),
});

const recipeRaw: fc.Arbitrary<RecipeRaw> = fc.record({
  templateIdx: num(0, 4096),
  titleIdx: num(0, 4096),
  gravity: num(FIXED_RANGES.gravity.min, FIXED_RANGES.gravity.max),
  wrap: fc.boolean(),
  paletteIdx: num(0, 4096),
  labelIdx: num(0, 4096),
  startBits: fc.array(fc.boolean(), { minLength: 8, maxLength: 8 }),
  counters: fc.array(counterRaw, { minLength: 0, maxLength: 3 }),
  tiles: fc.array(fc.array(num(0, 3), { minLength: 64, maxLength: 64 }), {
    minLength: 1,
    maxLength: 4,
  }),
  sfx: fc.array(sfxRaw, { minLength: 1, maxLength: 2 }),
  music: fc.array(musicRaw, { minLength: 0, maxLength: 1 }),
  audioSlots: fc.array(mix, { minLength: 1, maxLength: 3 }),
  defs: fc.array(defRaw, { minLength: 1, maxLength: 5 }),
  player: playerRaw,
  rules: fc.array(ruleRaw, { minLength: 1, maxLength: 5 }),
  winGoals: fc.array(mix, { minLength: 1, maxLength: 4 }),
  loseGoals: fc.array(mix, { minLength: 1, maxLength: 3 }),
  levels: fc.array(levelRaw, { minLength: 1, maxLength: 3 }),
});

// ----- builders: assets and art -----

function buildInstrument(r: InstrumentRaw): Instrument {
  return {
    volume: r.volume,
    envelope: { dir: pick(ENVELOPE_DIRS, r.env), period: r.envPeriod },
    duty: pick(DUTIES, r.duty),
    wave: [...r.wave],
    noiseMode: pick(NOISE_MODES, r.noise),
    sweep: { delta: r.sweepDelta, period: r.sweepPeriod },
  };
}

function buildTile(id: string, pixels: readonly number[]): Asset {
  const rows = Array.from({ length: 8 }, (_, r) =>
    pixels
      .slice(r * 8, r * 8 + 8)
      .map((p) => String(p % 4))
      .join(""),
  );
  return { id, kind: "tile", rows };
}

function buildSfx(id: string, raw: SfxRaw): Asset {
  return {
    id,
    kind: "sfx",
    channel: pick(CHANNELS, raw.channel),
    instrument: buildInstrument(raw.instrument),
    steps: raw.steps.map((s) => ({ pitch: s.rest ? CELL_REST : s.pitch, frames: s.frames })),
  };
}

function buildTrack(raw: TrackRaw): { instrument: Instrument; cells: number[] } {
  return {
    instrument: buildInstrument(raw.instrument),
    cells: raw.cells.map((c) => {
      if (c.idx % 3 === 0) return CELL_HOLD;
      if (c.idx % 3 === 1) return CELL_REST;
      return c.n % (LIMITS.pitchMax + 1);
    }),
  };
}

function buildMusic(id: string, raw: MusicRaw): Asset {
  const [a, b, c, d] = raw.tracks;
  return {
    id,
    kind: "music",
    rowFrames: raw.rowFrames,
    rows: raw.rows,
    tracks: [buildTrack(a), buildTrack(b), buildTrack(c), buildTrack(d)],
  };
}

// An art slot whose tiles fill one frame: 1 tile for an 8 px thing, 4 for a 16 px thing.
function buildArt(id: string, size: 8 | 16, raw: ArtRaw, tileIds: readonly string[]): ArtSlot {
  const width = size === 8 ? 1 : 4;
  const frames = Array.from({ length: raw.frames }, (_, f) =>
    Array.from({ length: width }, (_, t) =>
      pick(tileIds, raw.pixels[(f * width + t) % raw.pixels.length] ?? 0),
    ),
  );
  return { id, frames };
}

// ----- builders: player and entities -----

function buildPlayer(raw: PlayerRaw): Player {
  const control = pick(CONTROL_STYLES, raw.control);
  const allowed = CONTROL_ABILITIES[control];
  let abilities: Ability[] = ABILITIES.filter(
    (a, i) => raw.abilityBits[i] === true && allowed.includes(a),
  );
  // Each of these is a rule the validator checks, so the builder drops the offending ability.
  if (abilities.includes("double_jump") && !abilities.includes("jump")) {
    abilities = abilities.filter((a) => a !== "double_jump");
  }
  if (abilities.includes("dash") && abilities.includes("shoot")) {
    abilities = abilities.filter((a) => a !== "shoot");
  }
  return {
    control,
    abilities,
    health: raw.health,
    size: pick(SIZES, raw.size),
    artSlot: "art_player",
    walkSpeed: spd(raw.walk),
    runSpeed: spd(raw.run),
    jumpStrength: raw.jump,
    flapStrength: raw.flap,
    dashSpeed: raw.dashSpeed,
    dashFrames: raw.dashFrames,
    projectileSpeed: raw.projSpeed,
    projectileDef: abilities.includes("shoot") || raw.projectileOn ? "shot" : null,
  };
}

// A target for seek, flee, touch, and the like. Only the player-free variants may hit a touch's
// second side, because two player sides are a rule the validator rejects.
function match(r: Mix, ctx: Ctx, allowPlayer: boolean): Match {
  const variant = allowPlayer ? r.s % 3 : 1 + (r.s % 2);
  if (variant === 0) return { match: "player" };
  if (variant === 1) return { match: "kind", kind: pick(ENTITY_KINDS, r.n) };
  return { match: "def", def: pick(ctx.defs, r.m) };
}

function buildBehavior(kind: EntityKind, r: Mix, ctx: Ctx): Behavior {
  const type = pick(KIND_BEHAVIORS[kind], r.idx);
  switch (type) {
    case "drift":
      return { type, vx: vel(r.n), vy: vel(r.m) };
    case "patrol":
      return { type, axis: pick(AXES, r.m), speed: spd(r.s), ledgeTurn: r.flag };
    case "wander":
      return { type, speed: spd(r.s), everyFrames: 1 + (r.m % 120) };
    case "seek":
      return { type, target: match({ ...r, s: r.n }, ctx, true), speed: spd(r.s) };
    case "flee":
      return { type, target: match({ ...r, s: r.n }, ctx, true), speed: spd(r.s) };
    case "bounce":
      return { type, vx: vel(r.n), vy: vel(r.m) };
    case "shoot":
      return {
        type,
        def: "shot",
        everyFrames: 1 + (r.m % 600),
        dir: pick(DIRS, r.n),
        speed: r.s % 2049,
      };
    case "lifetime":
      return { type, frames: 1 + (r.m % 600) };
  }
}

function buildDef(id: string, kind: EntityKind, raw: DefRaw, ctx: Ctx): EntityDef {
  const role = pick(KIND_ROLES[kind], raw.kind.n);
  // A solid thing never falls or moves, so it carries no behaviors (validator: role_fields_mismatch).
  const solid = role === "solid";
  return {
    id,
    kind,
    role,
    size: pick(SIZES, raw.size),
    artSlot: `art_${id}`,
    gravity: solid ? false : raw.gravity,
    health: raw.health,
    damage: role === "hazard" ? raw.damage : 0,
    reward:
      kind === "coin" && role === "collectible"
        ? { counter: pick(ctx.counters, raw.kind.m), amount: raw.reward }
        : null,
    behaviors: solid ? [] : raw.behaviors.slice(0, 3).map((b) => buildBehavior(kind, b, ctx)),
  };
}

function buildTrigger(r: Mix, ctx: Ctx): Trigger {
  const type = pick(TRIGGERS, r.idx);
  switch (type) {
    case "game_start":
      return { type };
    case "button_pressed":
      return { type, button: pick(BUTTONS, r.n) };
    case "touch":
      return { type, a: match(r, ctx, true), b: match({ ...r, s: r.m }, ctx, false) };
    case "timer":
      return { type, frames: 1 + (r.m % 600), repeat: r.flag };
    case "health_zero":
      return { type, who: match(r, ctx, true) };
    case "counter_reached":
      return { type, counter: pick(ctx.counters, r.n), value: 1 + (r.m % 999) };
    case "area_entered":
      return { type, area: pick(ctx.areas, r.n) };
    case "all_collected":
      return { type, kind: pick(ENTITY_KINDS, r.n) };
    case "entity_destroyed":
      return { type, who: match(r, ctx, false) };
  }
}

// A third of the rules have no condition, which the schema stores as null.
function buildCondition(r: Mix, ctx: Ctx): Condition | null {
  const choice = r.idx % 3;
  if (choice === 0) return null;
  if (choice === 1) return { type: "flag_is", flag: pick(FLAGS, r.n), value: r.flag };
  return { type: "has_item", item: pick(ctx.items, r.n) };
}

function selector(r: Mix, ctx: Ctx): Selector {
  const variant = r.s % 3;
  if (variant === 0) return { ref: "player" };
  if (variant === 1) return { ref: "event_entity" };
  return { ref: "def", def: pick(ctx.defs, r.n) };
}

function buildAction(r: Mix, ctx: Ctx): Action {
  const type = pick(ACTIONS, r.idx);
  switch (type) {
    case "add_counter":
      return { type, counter: pick(ctx.counters, r.n), amount: (r.m % 101) - 50 };
    case "set_counter":
      return { type, counter: pick(ctx.counters, r.n), value: r.m % 1000 };
    case "change_health":
      return { type, target: selector(r, ctx), amount: (r.m % 19) - 9 };
    case "spawn":
      return {
        type,
        def: pick(ctx.defs, r.n),
        x: r.m % 16,
        y: r.s % 10,
        spreadX: r.n % 9,
      };
    case "destroy":
      return { type, target: selector(r, ctx) };
    case "set_velocity":
      return { type, target: selector(r, ctx), vx: vel(r.m), vy: vel(r.s) };
    case "teleport":
      return { type, target: selector(r, ctx), x: r.m % 16, y: r.s % 10 };
    case "play_sound":
      return { type, slot: pick(ctx.audioSlots, r.n) };
    case "show_text":
      return { type, text: pick(TEXTS, r.n) };
    case "set_flag":
      return { type, flag: pick(FLAGS, r.n), value: r.flag };
    case "change_level":
      return { type, level: pick(ctx.levels, r.n) };
    case "set_gravity":
      return { type, gravity: r.m % (FIXED_RANGES.gravity.max + 1) };
    case "toggle_ability":
      return { type, ability: pick(ctx.toggles, r.n), on: r.flag };
    case "screen_shake":
      return { type, frames: 1 + (r.m % 30) };
    case "win":
    case "lose":
      return { type };
  }
}

function buildWin(r: Mix, ctx: Ctx): WinGoal {
  const type = pick(WIN_GOALS, r.idx);
  switch (type) {
    case "collect_all":
      return { type, kind: pick(ENTITY_KINDS, r.n) };
    case "reach_exit":
      return { type, area: pick(ctx.areas, r.n) };
    case "survive":
      return { type, frames: 1 + (r.m % 36_000) };
    case "reach_counter":
      return { type, counter: pick(ctx.counters, r.n), value: 1 + (r.m % 999) };
  }
}

function buildLose(r: Mix, ctx: Ctx): LoseGoal {
  const type = pick(LOSE_GOALS, r.idx);
  switch (type) {
    case "health_zero":
      return { type };
    case "timer_out":
      return { type, frames: 1 + (r.m % 36_000) };
    case "reach_counter":
      return { type, counter: pick(ctx.counters, r.n), value: 1 + (r.m % 999) };
  }
}

// The map is built from the raw cells: each cell picks one legend character, so every row
// has exactly `width` characters and every character is in the legend.
function buildLevel(
  raw: LevelRaw,
  l: number,
  tileIds: readonly string[],
  defs: readonly string[],
): Level {
  const { width, height } = raw;
  const chars = Array.from({ length: raw.legendCount }, (_, i) =>
    pick(LEGEND_CHARS, raw.legendBase + i),
  );
  const legend = chars.map((ch, i) => ({ ch, tile: pick(tileIds, raw.legendTiles[i] ?? 0) }));
  const rows = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => pick(chars, raw.cells[y * width + x] ?? 0)).join(""),
  );
  // The first area always covers the whole level, so area references always resolve.
  const areas = [
    { id: `area_${l}_0`, x: 0, y: 0, w: width, h: height },
    ...raw.areas.map((a, j) => {
      const x = a.n % width;
      const y = a.m % height;
      return {
        id: `area_${l}_${j + 1}`,
        x,
        y,
        w: 1 + (a.s % (width - x)),
        h: 1 + (a.idx % (height - y)),
      };
    }),
  ];
  return {
    id: `level_${l}`,
    width,
    height,
    legend,
    rows,
    solidTiles: raw.solid.map((s) => pick(tileIds, s.idx)),
    start: { x: raw.start.n % width, y: raw.start.m % height },
    areas,
    placements: raw.placements.map((p, j) => ({
      id: `place_${j}`,
      def: pick(defs, p.idx),
      x: p.n % width,
      y: p.m % height,
    })),
    spawners: raw.spawners.map((s, j) => ({
      id: `spawn_${j}`,
      def: pick(defs, s.idx),
      startFrames: s.n % 601,
      everyFrames: 1 + (s.m % 600),
      x: s.s % width,
      y: s.idx % height,
      spreadX: s.n % 9,
      maxAlive: 1 + (s.m % 8),
    })),
  };
}

// Built-in entities every recipe has: the projectile the player and shooters fire, and a key
// that can start in the inventory or open a `has_item` condition.
const SHOT: EntityDef = {
  id: "shot",
  kind: "projectile",
  role: "hazard",
  size: 8,
  artSlot: "art_shot",
  gravity: false,
  health: 1,
  damage: 1,
  reward: null,
  behaviors: [{ type: "lifetime", frames: 120 }],
};
const KEY: EntityDef = {
  id: "key_item",
  kind: "key",
  role: "collectible",
  size: 8,
  artSlot: "art_key_item",
  gravity: false,
  health: 1,
  damage: 0,
  reward: null,
  behaviors: [],
};

function buildRecipe(raw: RecipeRaw): Recipe {
  const tileIds = raw.tiles.map((_, i) => `tile_${i}`);
  const tiles = raw.tiles.map((pixels, i) => buildTile(`tile_${i}`, pixels));
  const sfx = raw.sfx.map((s, i) => buildSfx(`sound_${i}`, s));
  const music = raw.music.map((m, i) => buildMusic(`music_${i}`, m));
  const assetIds = [...sfx.map((a) => a.id), ...music.map((a) => a.id)];

  const counters: Counter[] = [
    { id: "score", label: "SCORE", start: 0, max: 999_999 },
    ...raw.counters.map((c, i) => ({
      id: `counter_${i + 1}`,
      label: pick(LABELS, c.label),
      start: c.start,
      max: Math.max(c.max, c.start),
    })),
  ];

  const defInfos = raw.defs.map((d, i) => ({
    id: `def_${i}`,
    raw: d,
    kind: pick(ENTITY_KINDS, d.kind.idx),
  }));
  const defIds = [...defInfos.map((d) => d.id), SHOT.id, KEY.id];
  const items = [
    ...defInfos.filter((d) => d.kind === "item" || d.kind === "key").map((d) => d.id),
    KEY.id,
  ];

  const player = buildPlayer(raw.player);
  const toggles: Ability[] =
    player.projectileDef === null ? ABILITIES.filter((a) => a !== "shoot") : [...ABILITIES];
  const levelIds = raw.levels.map((_, l) => `level_${l}`);
  const areaIds = raw.levels.flatMap((lv, l) => [
    `area_${l}_0`,
    ...lv.areas.map((_, j) => `area_${l}_${j + 1}`),
  ]);
  const audioSlotIds = raw.audioSlots.map((_, i) => `slot_${i}`);
  const ctx: Ctx = {
    counters: counters.map((c) => c.id),
    defs: defIds,
    items,
    audioSlots: audioSlotIds,
    levels: levelIds,
    areas: areaIds,
    toggles,
  };

  const entityDefs: EntityDef[] = [
    ...defInfos.map((d) => buildDef(d.id, d.kind, d.raw, ctx)),
    SHOT,
    KEY,
  ];
  const artSlots: ArtSlot[] = [
    ...defInfos.map((d) => buildArt(`art_${d.id}`, pick(SIZES, d.raw.size), d.raw.art, tileIds)),
    buildArt("art_shot", 8, { frames: 1, pixels: [0] }, tileIds),
    buildArt("art_key_item", 8, { frames: 1, pixels: [0] }, tileIds),
    buildArt("art_player", player.size, raw.player.art, tileIds),
  ];

  const audioSlots: AudioSlot[] = raw.audioSlots.map((a, i) =>
    a.flag
      ? { id: `slot_${i}`, asset: null, preset: pick(SFX_PRESET_IDS, a.n) }
      : { id: `slot_${i}`, asset: pick(assetIds, a.n), preset: null },
  );

  const rules: Rule[] = raw.rules.map((rule, i) => ({
    id: `rule_${i}`,
    trigger: buildTrigger(rule.trigger, ctx),
    condition: buildCondition(rule.cond, ctx),
    actions: rule.actions.map((a) => buildAction(a, ctx)),
  }));

  return {
    schemaVersion: 1,
    engine: "arcade",
    engineVersion: 1,
    templateId: pick(TEMPLATE_IDS, raw.templateIdx),
    title: pick(TITLES, raw.titleIdx),
    world: { gravity: raw.gravity, wrap: raw.wrap },
    player,
    counters,
    entityDefs,
    rules,
    winGoals: raw.winGoals.map((g) => buildWin(g, ctx)),
    loseGoals: raw.loseGoals.map((g) => buildLose(g, ctx)),
    levels: raw.levels.map((lv, l) => buildLevel(lv, l, tileIds, defIds)),
    assets: [...tiles, ...sfx, ...music],
    artSlots,
    audioSlots,
    skin: {
      palette: pick(PALETTE_IDS, raw.paletteIdx),
      labelStyle: pick(LABEL_STYLE_IDS, raw.labelIdx),
    },
    startingItems: items.filter((_, i) => raw.startBits[i] === true),
  };
}

// Every part is chosen from its vocabulary list or compatibility table. The result passes
// validateRecipe, which the generator's own test checks over a fixed number of samples.
export const arbRecipe: fc.Arbitrary<ValidRecipe> = recipeRaw.map(
  (raw) => buildRecipe(raw) as ValidRecipe,
);
