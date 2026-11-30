// The Zod recipe schema: the one source of truth for the shape of a game (design "Recipe shape").
// Every object is strict, numbers use the 2.4 primitives, and `Recipe` is derived from the schema.
// Semantic checks (references, compatibility, art and map sizes, positions, endings) belong to the
// validator in task 3.2, not here.
// Spec: game-schema-and-template-system, task 3.1. Requirements 2.1 to 2.18.
import { BUTTON, type ButtonName, CELL_HOLD, CELL_REST, LIMITS } from "@retrogenie/console";
import { z } from "zod";
import { FIXED_RANGES, LIMIT_CODES, SCHEMA_LIMITS } from "./limits";
import { id, intIn, templateId, text } from "./primitives";
import {
  ABILITIES,
  AIM_MODES,
  CONTROL_STYLES,
  ENGINE_IDS,
  ENTITY_KINDS,
  LABEL_STYLE_IDS,
  PALETTE_IDS,
  ROLES,
} from "./vocabulary";

// ----- helpers -----

type Limit = keyof typeof SCHEMA_LIMITS;

// An integer in range. Over the bound reports the named limit's code.
const limited = (min: number, limit: Limit) => intIn(min, SCHEMA_LIMITS[limit], limit);
// A console format range. There are no schema limit codes for these, so out-of-range is `out_of_range`.
const inRange = (min: number, max: number) => intIn(min, max);

// A list of `min` to `max` items. Over the bound reports the limit's code, under it `out_of_range`.
function list<T extends z.ZodType>(item: T, min: number, limit: Limit) {
  return z
    .array(item)
    .min(min, { message: "out_of_range" })
    .max(SCHEMA_LIMITS[limit], { message: LIMIT_CODES[limit] });
}

// Tile coordinates on a level grid, counted from 0.
const column = () => inRange(0, SCHEMA_LIMITS.levelWidthMax - 1);
const row = () => inRange(0, SCHEMA_LIMITS.levelHeightMax - 1);

// Tile coordinates of a point on the level grid.
const point = () => z.strictObject({ x: column(), y: row() });

const sizeSchema = z.union([z.literal(8), z.literal(16)]);
const scoreInt = (min: number) => limited(min, "scoreMax");
const healthInt = (min: number) => limited(min, "healthMax");
const timerInt = (min: number) => limited(min, "timerFramesMax");

const BUTTON_NAMES = Object.keys(BUTTON) as [ButtonName, ...ButtonName[]];
const PALETTE_NAMES = PALETTE_IDS as [string, ...string[]];

// ----- match and selector -----

// Who a rule looks at. Selectors name what an action changes.
export const MatchSchema = z.discriminatedUnion("match", [
  z.strictObject({ match: z.literal("player") }),
  z.strictObject({ match: z.literal("kind"), kind: z.enum(ENTITY_KINDS) }),
  z.strictObject({ match: z.literal("def"), def: id() }),
]);

export const SelectorSchema = z.discriminatedUnion("ref", [
  z.strictObject({ ref: z.literal("player") }),
  z.strictObject({ ref: z.literal("event_entity") }),
  z.strictObject({ ref: z.literal("def"), def: id() }),
]);

// ----- behaviors -----

export const BehaviorSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("drift"),
    vx: inRange(FIXED_RANGES.velocity.min, FIXED_RANGES.velocity.max),
    vy: inRange(FIXED_RANGES.velocity.min, FIXED_RANGES.velocity.max),
  }),
  z.strictObject({
    type: z.literal("patrol"),
    axis: z.enum(["x", "y"]),
    speed: inRange(FIXED_RANGES.speed.min, FIXED_RANGES.speed.max),
    ledgeTurn: z.boolean(),
  }),
  z.strictObject({
    type: z.literal("wander"),
    speed: inRange(FIXED_RANGES.speed.min, FIXED_RANGES.speed.max),
    everyFrames: limited(1, "wanderFramesMax"),
  }),
  z.strictObject({
    type: z.literal("seek"),
    target: MatchSchema,
    speed: inRange(FIXED_RANGES.speed.min, FIXED_RANGES.speed.max),
  }),
  z.strictObject({
    type: z.literal("flee"),
    target: MatchSchema,
    speed: inRange(FIXED_RANGES.speed.min, FIXED_RANGES.speed.max),
  }),
  z.strictObject({
    type: z.literal("bounce"),
    vx: inRange(FIXED_RANGES.velocity.min, FIXED_RANGES.velocity.max),
    vy: inRange(FIXED_RANGES.velocity.min, FIXED_RANGES.velocity.max),
  }),
  z.strictObject({
    type: z.literal("shoot"),
    def: id(),
    everyFrames: timerInt(1),
    dir: z.enum(["left", "right", "up", "down", "toward_player"]),
    speed: inRange(0, FIXED_RANGES.velocity.max),
  }),
  z.strictObject({ type: z.literal("lifetime"), frames: timerInt(1) }),
]);

// ----- triggers, conditions, actions -----

export const TriggerSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("game_start") }),
  z.strictObject({ type: z.literal("button_pressed"), button: z.enum(BUTTON_NAMES) }),
  z.strictObject({ type: z.literal("touch"), a: MatchSchema, b: MatchSchema }),
  z.strictObject({ type: z.literal("timer"), frames: timerInt(1), repeat: z.boolean() }),
  z.strictObject({ type: z.literal("health_zero"), who: MatchSchema }),
  z.strictObject({ type: z.literal("counter_reached"), counter: id(), value: scoreInt(1) }),
  z.strictObject({ type: z.literal("area_entered"), area: id() }),
  z.strictObject({ type: z.literal("all_collected"), kind: z.enum(ENTITY_KINDS) }),
  z.strictObject({ type: z.literal("entity_destroyed"), who: MatchSchema }),
]);

// `null` is the normal case. The key is always present.
export const ConditionSchema = z.nullable(
  z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("flag_is"), flag: id(), value: z.boolean() }),
    z.strictObject({ type: z.literal("has_item"), item: id() }),
  ]),
);

export const ActionSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("add_counter"),
    counter: id(),
    amount: limited(-SCHEMA_LIMITS.scoreMax, "scoreMax"),
  }),
  z.strictObject({ type: z.literal("set_counter"), counter: id(), value: scoreInt(0) }),
  z.strictObject({
    type: z.literal("change_health"),
    target: SelectorSchema,
    amount: limited(-SCHEMA_LIMITS.healthMax, "healthMax"),
  }),
  z.strictObject({
    type: z.literal("spawn"),
    def: id(),
    x: column(),
    y: row(),
    spreadX: inRange(0, SCHEMA_LIMITS.levelWidthMax - 1),
  }),
  z.strictObject({ type: z.literal("destroy"), target: SelectorSchema }),
  z.strictObject({
    type: z.literal("set_velocity"),
    target: SelectorSchema,
    vx: inRange(FIXED_RANGES.velocity.min, FIXED_RANGES.velocity.max),
    vy: inRange(FIXED_RANGES.velocity.min, FIXED_RANGES.velocity.max),
  }),
  z.strictObject({ type: z.literal("teleport"), target: SelectorSchema, x: column(), y: row() }),
  z.strictObject({ type: z.literal("play_sound"), slot: id() }),
  z.strictObject({
    type: z.literal("show_text"),
    text: text(SCHEMA_LIMITS.textLengthMax, "textLengthMax"),
  }),
  z.strictObject({ type: z.literal("set_flag"), flag: id(), value: z.boolean() }),
  z.strictObject({ type: z.literal("change_level"), level: id() }),
  z.strictObject({
    type: z.literal("set_gravity"),
    gravity: inRange(FIXED_RANGES.gravity.min, FIXED_RANGES.gravity.max),
  }),
  z.strictObject({
    type: z.literal("toggle_ability"),
    ability: z.enum(ABILITIES),
    on: z.boolean(),
  }),
  z.strictObject({ type: z.literal("screen_shake"), frames: limited(1, "screenShakeFramesMax") }),
  z.strictObject({ type: z.literal("win") }),
  z.strictObject({ type: z.literal("lose") }),
]);

// ----- goals -----

// Win and lose goals are separate lists, so each schema lists only its own goal ids.
const reachCounter = z.strictObject({
  type: z.literal("reach_counter"),
  counter: id(),
  value: scoreInt(1),
});

export const WinGoalSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("collect_all"), kind: z.enum(ENTITY_KINDS) }),
  z.strictObject({ type: z.literal("reach_exit"), area: id() }),
  z.strictObject({ type: z.literal("survive"), frames: timerInt(1) }),
  reachCounter,
]);

export const LoseGoalSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("health_zero") }),
  z.strictObject({ type: z.literal("timer_out"), frames: timerInt(1) }),
  reachCounter,
]);

// ----- player, counters, entities -----

export const PlayerSchema = z.strictObject({
  control: z.enum(CONTROL_STYLES),
  abilities: z.array(z.enum(ABILITIES)),
  health: healthInt(1),
  size: sizeSchema,
  artSlot: id(),
  walkSpeed: inRange(FIXED_RANGES.speed.min, FIXED_RANGES.speed.max),
  runSpeed: inRange(FIXED_RANGES.speed.min, FIXED_RANGES.speed.max),
  jumpStrength: inRange(FIXED_RANGES.strength.min, FIXED_RANGES.strength.max),
  flapStrength: inRange(FIXED_RANGES.strength.min, FIXED_RANGES.strength.max),
  dashSpeed: inRange(0, FIXED_RANGES.velocity.max),
  dashFrames: limited(1, "dashFramesMax"),
  projectileSpeed: inRange(0, FIXED_RANGES.velocity.max),
  projectileDef: z.nullable(id()),
  // Optional, not defaulted: a default would write the key into every recipe and change cartridge ids.
  aim: z.enum(AIM_MODES).optional(),
});

// `start` must not exceed `max`, so a counter never begins above its own limit.
export const CounterSchema = z
  .strictObject({
    id: id(),
    label: text(SCHEMA_LIMITS.counterLabelMax, "counterLabelMax"),
    start: scoreInt(0),
    max: scoreInt(1),
  })
  .superRefine((counter, ctx) => {
    if (
      typeof counter.start === "number" &&
      typeof counter.max === "number" &&
      counter.start > counter.max
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["start"],
        message: "out_of_range",
        input: counter.start,
      });
    }
  });

export const EntityDefSchema = z.strictObject({
  id: id(),
  kind: z.enum(ENTITY_KINDS),
  role: z.enum(ROLES),
  size: sizeSchema,
  artSlot: id(),
  gravity: z.boolean(),
  health: healthInt(1),
  damage: healthInt(0),
  reward: z.nullable(z.strictObject({ counter: id(), amount: scoreInt(0) })),
  behaviors: list(BehaviorSchema, 0, "behaviorsPerEntityMax"),
});

// ----- rules -----

export const RuleSchema = z.strictObject({
  id: id(),
  trigger: TriggerSchema,
  condition: ConditionSchema,
  actions: list(ActionSchema, 1, "actionsPerRuleMax"),
});

// ----- levels -----

// One character of the level legend. Which characters are allowed is the validator's check.
const legendChar = z.string().refine((value) => [...value].length === 1, { message: "bad_text" });

export const AreaSchema = z.strictObject({
  id: id(),
  x: column(),
  y: row(),
  w: inRange(1, SCHEMA_LIMITS.levelWidthMax),
  h: inRange(1, SCHEMA_LIMITS.levelHeightMax),
});

export const PlacementSchema = z.strictObject({
  id: id(),
  def: id(),
  x: column(),
  y: row(),
});

export const SpawnerSchema = z.strictObject({
  id: id(),
  def: id(),
  startFrames: timerInt(0),
  everyFrames: timerInt(1),
  x: column(),
  y: row(),
  spreadX: inRange(0, SCHEMA_LIMITS.levelWidthMax - 1),
  maxAlive: limited(1, "liveEntitiesMax"),
});

export const LevelSchema = z.strictObject({
  id: id(),
  width: limited(1, "levelWidthMax"),
  height: limited(1, "levelHeightMax"),
  legend: z.array(z.strictObject({ ch: legendChar, tile: id() })),
  rows: z.array(z.string()),
  solidTiles: z.array(id()),
  start: point(),
  areas: list(AreaSchema, 0, "areasPerLevelMax"),
  placements: list(PlacementSchema, 0, "placementsPerLevelMax"),
  spawners: list(SpawnerSchema, 0, "spawnersPerLevelMax"),
});

// ----- assets (console formats) -----

// Channel numbers and duty cycles as the console defines them (see console audio types).
const channelSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const dutySchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);
const noiseModeSchema = z.union([z.literal(0), z.literal(1)]);
const envelopeDirSchema = z.union([z.literal(-1), z.literal(0), z.literal(1)]);

export const InstrumentSchema = z.strictObject({
  volume: inRange(0, LIMITS.volumeMax),
  envelope: z.strictObject({
    dir: envelopeDirSchema,
    // Period 0 is the console's "no envelope" value, as in its presets.
    period: inRange(0, LIMITS.envelopePeriodMax),
  }),
  duty: dutySchema,
  wave: z.array(inRange(0, LIMITS.waveLevels - 1)).length(LIMITS.waveSamples),
  noiseMode: noiseModeSchema,
  sweep: z.strictObject({
    delta: inRange(-LIMITS.sweepDeltaMax, LIMITS.sweepDeltaMax),
    // Period 0 with delta 0 is the console's "no sweep" value (NO_SWEEP in its presets).
    period: inRange(0, LIMITS.sweepPeriodMax),
  }),
});

const sfxStepSchema = z.strictObject({
  pitch: z.union([z.literal(CELL_REST), inRange(0, LIMITS.pitchMax)]),
  frames: inRange(1, LIMITS.sfxStepFramesMax),
});

const musicCellSchema = z.union([
  z.literal(CELL_HOLD),
  z.literal(CELL_REST),
  inRange(0, LIMITS.pitchMax),
]);

const musicTrackSchema = z.strictObject({
  instrument: InstrumentSchema,
  cells: z.array(musicCellSchema),
});

const tileAsset = z.strictObject({
  id: id(),
  kind: z.literal("tile"),
  // Eight rows of eight shade digits, 0 (lightest) to 3 (darkest).
  rows: z.array(z.string().regex(/^[0-3]{8}$/, { message: "bad_tile_row" })).length(8),
});

const sfxAsset = z.strictObject({
  id: id(),
  kind: z.literal("sfx"),
  channel: channelSchema,
  instrument: InstrumentSchema,
  steps: z
    .array(sfxStepSchema)
    .min(1, { message: "out_of_range" })
    .max(LIMITS.sfxStepsMax, { message: "out_of_range" }),
});

const musicAsset = z.strictObject({
  id: id(),
  kind: z.literal("music"),
  rowFrames: inRange(1, LIMITS.rowFramesMax),
  rows: inRange(1, LIMITS.musicRowsMax),
  tracks: z.tuple([musicTrackSchema, musicTrackSchema, musicTrackSchema, musicTrackSchema]),
});

export const AssetSchema = z.discriminatedUnion("kind", [tileAsset, sfxAsset, musicAsset]);

// ----- slots and skin -----

export const ArtSlotSchema = z.strictObject({
  id: id(),
  frames: list(z.array(id()), 1, "artFramesMax"),
});

// Exactly one of `asset` and `preset` is set. The validator checks that and the preset names.
export const AudioSlotSchema = z.strictObject({
  id: id(),
  asset: z.nullable(id()),
  preset: z.nullable(id()),
});

export const SkinSchema = z.strictObject({
  palette: z.enum(PALETTE_NAMES),
  labelStyle: z.enum(LABEL_STYLE_IDS),
});

export const WorldSchema = z.strictObject({
  gravity: inRange(FIXED_RANGES.gravity.min, FIXED_RANGES.gravity.max),
  wrap: z.boolean(),
});

// ----- the recipe -----

export const RecipeSchema = z.strictObject({
  schemaVersion: intIn(1, Number.MAX_SAFE_INTEGER),
  engine: z.enum(ENGINE_IDS),
  engineVersion: intIn(1, Number.MAX_SAFE_INTEGER),
  templateId: templateId(),
  title: text(SCHEMA_LIMITS.titleLengthMax, "titleLengthMax"),
  world: WorldSchema,
  player: PlayerSchema,
  counters: list(CounterSchema, 1, "countersMax"),
  entityDefs: list(EntityDefSchema, 0, "entityDefsMax"),
  rules: list(RuleSchema, 0, "rulesMax"),
  winGoals: list(WinGoalSchema, 0, "goalsMax"),
  loseGoals: list(LoseGoalSchema, 0, "goalsMax"),
  levels: list(LevelSchema, 1, "levelsMax"),
  assets: z.array(AssetSchema),
  artSlots: list(ArtSlotSchema, 0, "artSlotsMax"),
  audioSlots: list(AudioSlotSchema, 0, "audioSlotsMax"),
  skin: SkinSchema,
  startingItems: list(id(), 0, "inventorySlots"),
});

export type Recipe = z.infer<typeof RecipeSchema>;
