// Pins the validator: the five stages, one accept and one reject for every error code of the
// groups References, Compatibility, Art and map, Position, Ending, Versions, and Size, the
// console bank counts (D-83), hostile values, and the result shape (D-82).
// Paths follow `.kiro/specs/game-schema-and-template-system/clarifications.md`. Where it is
// silent, a test checks that the error sits at or below the entry the requirement names
// (`exact: false`), so the test pins the code and the entry, not a guess about the leaf.
// `too_large` has no trigger in the spec, so it has no test.
// Spec: game-schema-and-template-system, task 3.2. Requirements 3.2, 3.3, 3.8, 4.1 to 4.18, 5.20.
import { afterEach, describe, expect, it, vi } from "vitest";
import { ERROR_CODES } from "./errors";
import { LIMIT_CODES, SCHEMA_LIMITS } from "./limits";
import type { Recipe } from "./recipe";
import { standInSizeFns } from "./stand-in";
import { type EditContext, validateRecipe } from "./validate";
import { deepFreeze, PALETTE_IDS } from "./vocabulary";

type Seg = string | number;
type Path = readonly Seg[];
type Edit = readonly [Path, unknown];
type Json = Record<string, unknown>;
interface Found {
  readonly code: string;
  readonly path: readonly Seg[];
}

// ----- fixture: one hand-written valid recipe and small builders -----

const tileRows = (shade: string): string[] => Array.from({ length: 8 }, () => shade.repeat(8));
const instrument = () => ({
  volume: 8,
  envelope: { dir: 0 as const, period: 0 },
  duty: 0 as const,
  wave: Array.from({ length: 32 }, () => 0),
  noiseMode: 0 as const,
  sweep: { delta: 0, period: 0 },
});
const musicTrack = () => ({ instrument: instrument(), cells: [60, -1, -2, 60] });

const BASE: Recipe = {
  schemaVersion: 1,
  engine: "arcade",
  engineVersion: 1,
  templateId: "test-recipe",
  title: "TEST GAME",
  world: { gravity: 32, wrap: false },
  player: {
    control: "platform",
    abilities: ["jump"],
    health: 3,
    size: 8,
    artSlot: "blob_art",
    walkSpeed: 256,
    runSpeed: 384,
    jumpStrength: 768,
    flapStrength: 512,
    dashSpeed: 768,
    dashFrames: 8,
    projectileSpeed: 512,
    projectileDef: null,
  },
  counters: [{ id: "score", label: "SCORE", start: 0, max: 999 }],
  entityDefs: [
    {
      id: "ghost_enemy",
      kind: "enemy",
      role: "hazard",
      size: 8,
      artSlot: "blob_art",
      gravity: false,
      health: 1,
      damage: 1,
      reward: null,
      behaviors: [{ type: "patrol", axis: "x", speed: 128, ledgeTurn: false }],
    },
    {
      id: "star_coin",
      kind: "coin",
      role: "collectible",
      size: 8,
      artSlot: "blob_art",
      gravity: false,
      health: 1,
      damage: 0,
      reward: { counter: "score", amount: 10 },
      behaviors: [],
    },
  ],
  rules: [
    {
      id: "grab_coin",
      trigger: { type: "touch", a: { match: "player" }, b: { match: "def", def: "star_coin" } },
      condition: null,
      actions: [
        { type: "add_counter", counter: "score", amount: 10 },
        { type: "play_sound", slot: "blip_slot" },
      ],
    },
  ],
  winGoals: [{ type: "collect_all", kind: "coin" }],
  loseGoals: [{ type: "health_zero" }],
  levels: [
    {
      id: "level_one",
      width: 8,
      height: 4,
      legend: [{ ch: ".", tile: "floor" }],
      rows: ["........", "........", "........", "........"],
      solidTiles: [],
      start: { x: 1, y: 1 },
      areas: [{ id: "exit_zone", x: 6, y: 1, w: 2, h: 2 }],
      placements: [{ id: "coin_one", def: "star_coin", x: 3, y: 1 }],
      spawners: [
        {
          id: "spawn_one",
          def: "ghost_enemy",
          startFrames: 0,
          everyFrames: 60,
          x: 6,
          y: 0,
          spreadX: 0,
          maxAlive: 2,
        },
      ],
    },
  ],
  assets: [
    { id: "floor", kind: "tile", rows: tileRows("1") },
    { id: "blob", kind: "tile", rows: tileRows("2") },
    {
      id: "blip",
      kind: "sfx",
      channel: 0,
      instrument: instrument(),
      steps: [
        { pitch: 440, frames: 4 },
        { pitch: -2, frames: 2 },
      ],
    },
    {
      id: "tune",
      kind: "music",
      rowFrames: 10,
      rows: 4,
      tracks: [musicTrack(), musicTrack(), musicTrack(), musicTrack()],
    },
  ],
  artSlots: [{ id: "blob_art", frames: [["blob"]] }],
  audioSlots: [
    { id: "blip_slot", asset: "blip", preset: null },
    { id: "tune_slot", asset: "tune", preset: null },
  ],
  skin: { palette: PALETTE_IDS[0] as Recipe["skin"]["palette"], labelStyle: "plain_cart" },
  startingItems: [],
};

const CTX: EditContext = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };

const entityDef = (over: Json): Json => ({
  id: "extra_def",
  kind: "enemy",
  role: "neutral",
  size: 8,
  artSlot: "blob_art",
  gravity: false,
  health: 1,
  damage: 0,
  reward: null,
  behaviors: [],
  ...over,
});
const rule = (id: string, trigger: Json, actions: Json[], condition: Json | null = null): Json => ({
  id,
  trigger,
  condition,
  actions,
});
const tileAsset = (id: string): Json => ({ id, kind: "tile", rows: tileRows("1") });
const sfxAsset = (id: string): Json => ({
  id,
  kind: "sfx",
  channel: 0,
  instrument: instrument(),
  steps: [{ pitch: 440, frames: 4 }],
});
const musicAsset = (id: string): Json => ({
  id,
  kind: "music",
  rowFrames: 10,
  rows: 4,
  tracks: [musicTrack(), musicTrack(), musicTrack(), musicTrack()],
});
const many = (n: number, make: (i: number) => Json): Json[] =>
  Array.from({ length: n }, (_, i) => make(i));

// Rule 1 of a recipe built from BASE.
const RULE_AT_1 = (trigger: Json, actions: Json[], condition: Json | null = null): Edit => [
  ["rules", 1],
  rule("extra_rule", trigger, actions, condition),
];
const SOME_ACTION: Json = { type: "screen_shake", frames: 5 };
const WITH_PROJECTILE: readonly Edit[] = [
  [["entityDefs", 2], entityDef({ id: "bullet", kind: "projectile", role: "neutral" })],
];

// ----- helpers -----

function setAt(root: unknown, path: Path, value: unknown): unknown {
  if (path.length === 0) {
    return value;
  }
  const [head, ...rest] = path as [Seg, ...Seg[]];
  const copy: unknown = Array.isArray(root) ? [...root] : { ...(root as object) };
  (copy as Record<Seg, unknown>)[head] = setAt((root as Record<Seg, unknown>)[head], rest, value);
  return copy;
}
function build(edits: readonly Edit[]): unknown {
  let root: unknown = structuredClone(BASE);
  for (const [path, value] of edits) {
    root = setAt(root, path, structuredClone(value));
  }
  return root;
}
function omit(path: Path): unknown {
  const root = structuredClone(BASE) as unknown;
  let node = root as Record<Seg, unknown>;
  for (const key of path.slice(0, -1)) {
    node = node[key] as Record<Seg, unknown>;
  }
  delete node[path[path.length - 1] as Seg];
  return root;
}
function run(input: unknown, ctx: EditContext = CTX) {
  return validateRecipe(input, ctx);
}
function errorsOf(input: unknown, ctx: EditContext = CTX): readonly Found[] {
  const r = run(input, ctx);
  return r.ok ? [] : r.error;
}
const same = (a: Path, b: Path) => a.length === b.length && b.every((s, i) => a[i] === s);
const under = (path: Path, prefix: Path) =>
  prefix.length <= path.length && prefix.every((s, i) => path[i] === s);
function hasError(errors: readonly Found[], code: string, path: Path, exact = true): boolean {
  return errors.some((e) => e.code === code && (exact ? same(e.path, path) : under(e.path, path)));
}
function expectRejected(input: unknown, code: string, path: Path, exact = true): void {
  const r = run(input);
  expect(r.ok, `${code} expected, but the recipe was accepted`).toBe(false);
  const errors = r.ok ? [] : r.error;
  expect(
    hasError(errors, code, path, exact),
    `${code} at ${path.join(".") || "(root)"} in ${JSON.stringify(errors)}`,
  ).toBe(true);
}
// Runs the validator and reports a throw instead of letting it escape.
function attempt(input: unknown): {
  readonly threw: boolean;
  readonly ok: boolean;
  readonly errors: readonly Found[];
} {
  try {
    const r = run(input);
    return { threw: false, ok: r.ok, errors: r.ok ? [] : r.error };
  } catch {
    return { threw: true, ok: false, errors: [] };
  }
}
function expectAccepted(input: unknown): void {
  const r = run(input);
  expect(r.ok, JSON.stringify(r.ok ? [] : r.error)).toBe(true);
}
// R4.13: every entry has a code from the fixed list and a path of field names, indices, and ids.
function expectWellFormed(errors: readonly Found[]): void {
  expect(errors.length).toBeGreaterThan(0);
  for (const e of errors) {
    expect(ERROR_CODES as readonly string[], e.code).toContain(e.code);
    expect(Object.keys(e).sort(), JSON.stringify(e)).toEqual(["code", "path"]);
    for (const seg of e.path) {
      if (typeof seg === "number") {
        expect(Number.isInteger(seg) && seg >= 0, JSON.stringify(e)).toBe(true);
      } else {
        expect(seg, JSON.stringify(e)).toMatch(/^[A-Za-z][A-Za-z0-9_]*$/);
      }
    }
  }
}

// ----- the table: one accept and one or more rejects for each code -----

interface AcceptCase {
  readonly name: string;
  readonly edits: readonly Edit[];
}
interface RejectCase {
  readonly name: string;
  readonly edits: readonly Edit[];
  readonly path: Path;
  readonly exact?: boolean;
}
interface CodeCase {
  readonly code: string;
  readonly accepts: readonly AcceptCase[];
  readonly rejects: readonly RejectCase[];
}

// Valid references of every kind at once.
const RICH: readonly Edit[] = [
  ...WITH_PROJECTILE,
  [["entityDefs", 3], entityDef({ id: "magic_key", kind: "key", role: "collectible" })],
  [
    ["player", "abilities"],
    ["jump", "shoot"],
  ],
  [["player", "projectileDef"], "bullet"],
  [["startingItems"], ["magic_key"]],
  RULE_AT_1(
    { type: "area_entered", area: "exit_zone" },
    [{ type: "change_level", level: "level_one" }],
    { type: "has_item", item: "magic_key" },
  ),
  [["audioSlots", 2], { id: "hit_slot", asset: null, preset: "hit" }],
];
const SHOOT_EDITS: readonly Edit[] = [
  [
    ["player", "abilities"],
    ["jump", "shoot"],
  ],
];
const BIG_SLOT: Edit = [
  ["artSlots", 1],
  { id: "big_art", frames: [["blob", "blob", "blob", "blob"]] },
];

const CASES: readonly CodeCase[] = [
  // ----- References -----
  {
    code: "unknown_reference",
    accepts: [{ name: "references that all exist", edits: RICH }],
    rejects: [
      {
        name: "projectileDef",
        edits: [...SHOOT_EDITS, [["player", "projectileDef"], "nothing_here"]],
        path: ["player", "projectileDef"],
      },
      {
        name: "player art slot",
        edits: [[["player", "artSlot"], "no_art"]],
        path: ["player", "artSlot"],
      },
      {
        name: "entity art slot",
        edits: [[["entityDefs", 0, "artSlot"], "no_art"]],
        path: ["entityDefs", 0, "artSlot"],
      },
      {
        name: "reward counter",
        edits: [[["entityDefs", 1, "reward", "counter"], "no_counter"]],
        path: ["entityDefs", 1, "reward", "counter"],
      },
      {
        name: "play_sound slot",
        edits: [[["rules", 0, "actions", 1, "slot"], "no_slot"]],
        path: ["rules", 0, "actions", 1, "slot"],
      },
      {
        name: "add_counter counter",
        edits: [[["rules", 0, "actions", 0, "counter"], "no_counter"]],
        path: ["rules", 0, "actions", 0, "counter"],
      },
      {
        name: "placement def",
        edits: [[["levels", 0, "placements", 0, "def"], "no_def"]],
        path: ["levels", 0, "placements", 0, "def"],
      },
      {
        name: "change_level level",
        edits: [RULE_AT_1({ type: "game_start" }, [{ type: "change_level", level: "no_level" }])],
        path: ["rules", 1, "actions", 0, "level"],
      },
      {
        name: "area_entered area",
        edits: [RULE_AT_1({ type: "area_entered", area: "no_area" }, [SOME_ACTION])],
        path: ["rules", 1, "trigger", "area"],
      },
      {
        name: "reach_exit area",
        edits: [[["winGoals", 1], { type: "reach_exit", area: "no_area" }]],
        path: ["winGoals", 1, "area"],
      },
      {
        name: "starting item",
        edits: [[["startingItems"], ["no_item"]]],
        path: ["startingItems", 0],
      },
      {
        name: "sound preset",
        edits: [[["audioSlots", 2], { id: "odd_slot", asset: null, preset: "no_such_preset" }]],
        path: ["audioSlots", 2, "preset"],
      },
      {
        name: "audio slot asset",
        edits: [[["audioSlots", 0, "asset"], "no_asset"]],
        path: ["audioSlots", 0, "asset"],
      },
      {
        name: "art frame tile",
        edits: [[["artSlots", 0, "frames", 0, 0], "no_tile"]],
        path: ["artSlots", 0, "frames", 0, 0],
      },
    ],
  },
  {
    code: "wrong_kind_reference",
    accepts: [{ name: "references of the right kind", edits: RICH }],
    rejects: [
      {
        name: "projectileDef names a coin",
        edits: [...SHOOT_EDITS, [["player", "projectileDef"], "star_coin"]],
        path: ["player", "projectileDef"],
      },
      {
        name: "legend tile is a sound",
        edits: [[["levels", 0, "legend", 0, "tile"], "blip"]],
        path: ["levels", 0, "legend", 0, "tile"],
      },
      {
        name: "solid tile is a sound",
        edits: [[["levels", 0, "solidTiles"], ["blip"]]],
        path: ["levels", 0, "solidTiles", 0],
      },
      {
        name: "art frame is a sound",
        edits: [[["artSlots", 0, "frames", 0, 0], "blip"]],
        path: ["artSlots", 0, "frames", 0, 0],
      },
      {
        name: "audio slot asset is a tile",
        edits: [[["audioSlots", 0, "asset"], "floor"]],
        path: ["audioSlots", 0, "asset"],
      },
      {
        name: "has_item names a coin",
        edits: [
          RULE_AT_1({ type: "game_start" }, [SOME_ACTION], { type: "has_item", item: "star_coin" }),
        ],
        path: ["rules", 1, "condition", "item"],
      },
    ],
  },
  {
    code: "duplicate_id",
    accepts: [
      {
        name: "a new id, and an id that is only reused in another array",
        edits: [
          [["entityDefs", 2], entityDef({ id: "grab_coin" })],
          [["entityDefs", 3], entityDef({ id: "fresh_def" })],
        ],
      },
    ],
    rejects: [
      {
        name: "entity definitions",
        edits: [[["entityDefs", 2], entityDef({ id: "star_coin" })]],
        path: ["entityDefs", 2],
      },
      {
        name: "rules",
        edits: [[["rules", 1], rule("grab_coin", { type: "game_start" }, [SOME_ACTION])]],
        path: ["rules", 1],
      },
      {
        name: "assets",
        edits: [[["assets", 4], tileAsset("floor")]],
        path: ["assets", 4],
      },
      {
        name: "counters",
        edits: [[["counters", 1], { id: "score", label: "TWO", start: 0, max: 5 }]],
        path: ["counters", 1],
      },
      {
        name: "placements",
        edits: [[["levels", 0, "placements", 1], { id: "coin_one", def: "star_coin", x: 4, y: 1 }]],
        path: ["levels", 0, "placements", 1],
      },
      {
        name: "levels",
        edits: [[["levels", 1], structuredClone(BASE.levels[0])]],
        path: ["levels", 1],
      },
    ],
  },
  {
    code: "reserved_id",
    accepts: [
      {
        name: "an id that only starts with the reserved word",
        edits: [[["entityDefs", 2], entityDef({ id: "player_two" })]],
      },
    ],
    rejects: [
      {
        name: "entity definition",
        edits: [[["entityDefs", 2], entityDef({ id: "player" })]],
        path: ["entityDefs", 2],
      },
      {
        name: "counter",
        edits: [[["counters", 1], { id: "player", label: "P", start: 0, max: 5 }]],
        path: ["counters", 1],
      },
      {
        name: "rule",
        edits: [[["rules", 1], rule("player", { type: "game_start" }, [SOME_ACTION])]],
        path: ["rules", 1],
      },
    ],
  },
  // ----- Compatibility -----
  {
    code: "incompatible_kind_role",
    accepts: [
      {
        name: "roles the kind allows",
        edits: [
          [["entityDefs", 0, "role"], "neutral"],
          [["entityDefs", 0, "damage"], 0],
          [["entityDefs", 2], entityDef({ id: "gate", kind: "door", role: "solid" })],
        ],
      },
    ],
    rejects: [
      {
        name: "an enemy that is solid",
        edits: [
          [["entityDefs", 0, "role"], "solid"],
          [["entityDefs", 0, "damage"], 0],
          [["entityDefs", 0, "behaviors"], []],
        ],
        path: ["entityDefs", 0],
        exact: false,
      },
      {
        name: "a door that is neutral",
        edits: [[["entityDefs", 2], entityDef({ id: "gate", kind: "door", role: "neutral" })]],
        path: ["entityDefs", 2],
        exact: false,
      },
    ],
  },
  {
    code: "incompatible_control_ability",
    accepts: [
      {
        name: "abilities the control style allows",
        edits: [
          [["player", "control"], "flap"],
          [
            ["player", "abilities"],
            ["dash", "phase"],
          ],
        ],
      },
    ],
    rejects: [
      {
        name: "jump on a flap player",
        edits: [
          [["player", "control"], "flap"],
          [["player", "abilities"], ["jump"]],
        ],
        path: ["player", "abilities"],
        exact: false,
      },
      {
        name: "double_jump on a four_way player",
        edits: [
          [["player", "control"], "four_way"],
          [["player", "abilities"], ["double_jump"]],
        ],
        path: ["player", "abilities"],
        exact: false,
      },
    ],
  },
  {
    code: "incompatible_kind_behavior",
    accepts: [
      {
        name: "a projectile with lifetime",
        edits: [
          [
            ["entityDefs", 2],
            entityDef({
              id: "bolt",
              kind: "projectile",
              role: "neutral",
              behaviors: [{ type: "lifetime", frames: 60 }],
            }),
          ],
        ],
      },
    ],
    rejects: [
      {
        name: "a projectile with drift",
        edits: [
          [
            ["entityDefs", 2],
            entityDef({
              id: "bolt",
              kind: "projectile",
              role: "neutral",
              behaviors: [{ type: "drift", vx: 0, vy: 0 }],
            }),
          ],
        ],
        path: ["entityDefs", 2],
        exact: false,
      },
      {
        name: "a door with patrol",
        edits: [
          [
            ["entityDefs", 2],
            entityDef({
              id: "gate",
              kind: "door",
              role: "solid",
              behaviors: [{ type: "patrol", axis: "x", speed: 1, ledgeTurn: false }],
            }),
          ],
        ],
        path: ["entityDefs", 2],
        exact: false,
      },
    ],
  },
  {
    code: "ability_needs_jump",
    accepts: [
      {
        name: "double_jump with jump",
        edits: [
          [
            ["player", "abilities"],
            ["jump", "double_jump"],
          ],
        ],
      },
    ],
    rejects: [
      {
        name: "double_jump alone",
        edits: [[["player", "abilities"], ["double_jump"]]],
        path: ["player", "abilities"],
        exact: false,
      },
    ],
  },
  {
    code: "ability_conflict",
    accepts: [
      {
        name: "dash with phase",
        edits: [
          [
            ["player", "abilities"],
            ["jump", "dash", "phase"],
          ],
        ],
      },
    ],
    rejects: [
      {
        name: "dash and shoot together",
        edits: [
          ...WITH_PROJECTILE,
          [["player", "projectileDef"], "bullet"],
          [
            ["player", "abilities"],
            ["dash", "shoot"],
          ],
        ],
        path: ["player", "abilities"],
        exact: false,
      },
    ],
  },
  {
    code: "shoot_needs_projectile",
    accepts: [
      {
        name: "shoot with a projectile definition",
        edits: [
          ...WITH_PROJECTILE,
          [["player", "projectileDef"], "bullet"],
          [
            ["player", "abilities"],
            ["jump", "shoot"],
          ],
        ],
      },
      {
        name: "toggle_ability that turns shoot off, with no projectile",
        edits: [
          RULE_AT_1({ type: "game_start" }, [
            { type: "toggle_ability", ability: "shoot", on: false },
          ]),
        ],
      },
    ],
    rejects: [
      {
        name: "shoot ability with projectileDef null",
        edits: [
          [
            ["player", "abilities"],
            ["jump", "shoot"],
          ],
        ],
        path: ["player", "abilities", 1],
      },
      {
        name: "a rule that turns shoot on with projectileDef null",
        edits: [
          RULE_AT_1({ type: "game_start" }, [
            { type: "toggle_ability", ability: "shoot", on: true },
          ]),
        ],
        path: ["rules", 1, "actions", 0],
      },
    ],
  },
  {
    code: "role_fields_mismatch",
    accepts: [
      {
        name: "fields that match each role",
        edits: [
          [["entityDefs", 0, "damage"], 2],
          [["entityDefs", 2], entityDef({ id: "stone", kind: "wall", role: "solid" })],
          [["entityDefs", 3], entityDef({ id: "plain_coin", kind: "coin", role: "neutral" })],
        ],
      },
    ],
    rejects: [
      {
        name: "a hazard with damage 0",
        edits: [[["entityDefs", 0, "damage"], 0]],
        path: ["entityDefs", 0],
        exact: false,
      },
      {
        name: "a collectible with damage",
        edits: [[["entityDefs", 1, "damage"], 1]],
        path: ["entityDefs", 1],
        exact: false,
      },
      {
        name: "a collectible coin without a reward",
        edits: [[["entityDefs", 1, "reward"], null]],
        path: ["entityDefs", 1],
        exact: false,
      },
      {
        name: "a reward on an enemy",
        edits: [[["entityDefs", 0, "reward"], { counter: "score", amount: 1 }]],
        path: ["entityDefs", 0],
        exact: false,
      },
      {
        name: "a solid role with gravity",
        edits: [
          [
            ["entityDefs", 2],
            entityDef({ id: "stone", kind: "wall", role: "solid", gravity: true }),
          ],
        ],
        path: ["entityDefs", 2],
        exact: false,
      },
      {
        name: "a solid role with a behavior",
        edits: [
          [
            ["entityDefs", 2],
            entityDef({
              id: "stone",
              kind: "wall",
              role: "solid",
              behaviors: [{ type: "lifetime", frames: 5 }],
            }),
          ],
        ],
        path: ["entityDefs", 2],
        exact: false,
      },
    ],
  },
  {
    code: "selector_not_allowed",
    accepts: [
      {
        name: "player against a kind, destroyed def, health_zero of the player",
        edits: [
          RULE_AT_1(
            { type: "touch", a: { match: "player" }, b: { match: "kind", kind: "enemy" } },
            [SOME_ACTION],
          ),
          [
            ["rules", 2],
            rule(
              "gone_rule",
              { type: "entity_destroyed", who: { match: "def", def: "ghost_enemy" } },
              [SOME_ACTION],
            ),
          ],
          [
            ["rules", 3],
            rule("dead_rule", { type: "health_zero", who: { match: "player" } }, [SOME_ACTION]),
          ],
        ],
      },
    ],
    rejects: [
      {
        name: "touch with both sides player",
        edits: [
          RULE_AT_1({ type: "touch", a: { match: "player" }, b: { match: "player" } }, [
            SOME_ACTION,
          ]),
        ],
        path: ["rules", 1, "trigger", "b"],
      },
      {
        name: "entity_destroyed of the player",
        edits: [RULE_AT_1({ type: "entity_destroyed", who: { match: "player" } }, [SOME_ACTION])],
        path: ["rules", 1, "trigger", "who"],
      },
    ],
  },
  {
    code: "start_button_reserved",
    accepts: [
      {
        name: "buttons other than Start",
        edits: [
          RULE_AT_1({ type: "button_pressed", button: "a" }, [SOME_ACTION]),
          [
            ["rules", 2],
            rule("sel_rule", { type: "button_pressed", button: "select" }, [SOME_ACTION]),
          ],
        ],
      },
    ],
    rejects: [
      {
        name: "button_pressed start",
        edits: [RULE_AT_1({ type: "button_pressed", button: "start" }, [SOME_ACTION])],
        path: ["rules", 1, "trigger"],
      },
    ],
  },
  // ----- Art and map -----
  {
    code: "art_size_mismatch",
    accepts: [
      {
        name: "a 16 px player on a 4-tile slot, and a slot with several 1-tile frames",
        edits: [
          BIG_SLOT,
          [["player", "size"], 16],
          [["player", "artSlot"], "big_art"],
          [
            ["artSlots", 0, "frames"],
            [["blob"], ["floor"]],
          ],
        ],
      },
    ],
    rejects: [
      {
        name: "a 16 px player on a 1-tile slot",
        edits: [[["player", "size"], 16]],
        path: ["player", "artSlot"],
      },
      {
        name: "a 16 px entity on a 1-tile slot",
        edits: [[["entityDefs", 0, "size"], 16]],
        path: ["entityDefs", 0, "artSlot"],
      },
      {
        name: "an 8 px player on a 4-tile slot",
        edits: [BIG_SLOT, [["player", "artSlot"], "big_art"]],
        path: ["player", "artSlot"],
      },
      {
        name: "a slot frame with 2 tiles",
        edits: [[["artSlots", 0, "frames"], [["blob", "blob"]]]],
        path: ["artSlots", 0, "frames", 0],
      },
      {
        name: "a slot frame with 3 tiles",
        edits: [[["artSlots", 0, "frames"], [["blob", "blob", "blob"]]]],
        path: ["artSlots", 0, "frames", 0],
      },
    ],
  },
  {
    code: "bad_tile_row",
    accepts: [
      {
        name: "rows of eight digits from 0 to 3",
        edits: [[["assets", 0, "rows", 3], "00112233"]],
      },
    ],
    rejects: [
      {
        name: "a row of 7 digits",
        edits: [[["assets", 0, "rows", 3], "0123012"]],
        path: ["assets", 0, "rows", 3],
      },
      {
        name: "a row with a digit above 3",
        edits: [[["assets", 0, "rows", 3], "01234567"]],
        path: ["assets", 0, "rows", 3],
      },
      {
        name: "a row with a letter",
        edits: [[["assets", 1, "rows", 0], "0000000a"]],
        path: ["assets", 1, "rows", 0],
      },
    ],
  },
  {
    code: "tile_map_size",
    accepts: [{ name: "exactly height rows of width characters", edits: [] }],
    rejects: [
      {
        name: "too few rows",
        edits: [
          [
            ["levels", 0, "rows"],
            ["........", "........", "........"],
          ],
        ],
        path: ["levels", 0, "rows"],
      },
      {
        name: "too many rows",
        edits: [[["levels", 0, "rows", 4], "........"]],
        path: ["levels", 0, "rows"],
      },
      {
        name: "a row that is too short",
        edits: [[["levels", 0, "rows", 2], "......."]],
        path: ["levels", 0, "rows", 2],
      },
      {
        name: "a row that is too long",
        edits: [[["levels", 0, "rows", 3], "........."]],
        path: ["levels", 0, "rows", 3],
      },
    ],
  },
  {
    code: "tile_map_cell",
    accepts: [
      {
        name: "cells that are all in the legend",
        edits: [
          [["levels", 0, "legend", 1], { ch: "#", tile: "blob" }],
          [["levels", 0, "solidTiles"], ["blob"]],
          [["levels", 0, "rows", 2], "...#...."],
        ],
      },
    ],
    rejects: [
      {
        name: "a character outside the legend",
        edits: [[["levels", 0, "rows", 2], "...#...."]],
        path: ["levels", 0, "rows", 2],
      },
      {
        name: "a space",
        edits: [[["levels", 0, "rows", 0], "... ...."]],
        path: ["levels", 0, "rows", 0],
      },
    ],
  },
  {
    code: "audio_slot_source",
    accepts: [
      {
        name: "a preset only",
        edits: [[["audioSlots", 2], { id: "hit_slot", asset: null, preset: "hit" }]],
      },
    ],
    rejects: [
      {
        name: "an asset and a preset",
        edits: [[["audioSlots", 0, "preset"], "hit"]],
        path: ["audioSlots", 0],
        exact: false,
      },
      {
        name: "neither an asset nor a preset",
        edits: [[["audioSlots", 0, "asset"], null]],
        path: ["audioSlots", 0],
        exact: false,
      },
    ],
  },
  // ----- Position -----
  {
    code: "position_outside_level",
    accepts: [
      {
        name: "the last tile of the level, and spawn and teleport coordinates outside it (D-84)",
        edits: [
          [["levels", 0, "placements", 0, "x"], 7],
          [["levels", 0, "placements", 0, "y"], 3],
          [["levels", 0, "spawners", 0, "x"], 7],
          [["levels", 0, "spawners", 0, "y"], 3],
          [["levels", 0, "start", "x"], 7],
          [["levels", 0, "start", "y"], 3],
          RULE_AT_1({ type: "game_start" }, [
            { type: "spawn", def: "ghost_enemy", x: 100, y: 60, spreadX: 20 },
            { type: "teleport", target: { ref: "player" }, x: 90, y: 50 },
          ]),
        ],
      },
    ],
    rejects: [
      {
        name: "a placement at x equal to the width",
        edits: [[["levels", 0, "placements", 0, "x"], 8]],
        path: ["levels", 0, "placements", 0],
      },
      {
        name: "a placement at y equal to the height",
        edits: [[["levels", 0, "placements", 0, "y"], 4]],
        path: ["levels", 0, "placements", 0],
      },
      {
        name: "a spawner below the level",
        edits: [[["levels", 0, "spawners", 0, "y"], 4]],
        path: ["levels", 0, "spawners", 0],
      },
      {
        name: "a spawner right of the level",
        edits: [[["levels", 0, "spawners", 0, "x"], 8]],
        path: ["levels", 0, "spawners", 0],
      },
      {
        name: "a start right of the level",
        edits: [[["levels", 0, "start", "x"], 8]],
        path: ["levels", 0, "start"],
      },
      {
        name: "a start below the level",
        edits: [[["levels", 0, "start", "y"], 4]],
        path: ["levels", 0, "start"],
      },
    ],
  },
  {
    code: "area_outside_level",
    accepts: [
      {
        name: "an area that fits exactly, and one that covers the whole level",
        edits: [[["levels", 0, "areas", 1], { id: "whole_map", x: 0, y: 0, w: 8, h: 4 }]],
      },
    ],
    rejects: [
      {
        name: "an area too wide",
        edits: [[["levels", 0, "areas", 0, "w"], 3]],
        path: ["levels", 0, "areas", 0],
      },
      {
        name: "an area too tall",
        edits: [[["levels", 0, "areas", 0, "h"], 4]],
        path: ["levels", 0, "areas", 0],
      },
      {
        name: "an area that starts outside",
        edits: [[["levels", 0, "areas", 0], { id: "exit_zone", x: 8, y: 0, w: 1, h: 1 }]],
        path: ["levels", 0, "areas", 0],
      },
    ],
  },
  // ----- Ending -----
  {
    code: "no_win_path",
    accepts: [
      {
        name: "no win goal, but a rule with a win action",
        edits: [
          [["winGoals"], []],
          RULE_AT_1({ type: "counter_reached", counter: "score", value: 5 }, [{ type: "win" }]),
        ],
      },
    ],
    rejects: [
      { name: "no win goal and no win action", edits: [[["winGoals"], []]], path: ["winGoals"] },
      {
        name: "no win goal, and only a lose action",
        edits: [
          [["winGoals"], []],
          RULE_AT_1({ type: "counter_reached", counter: "score", value: 5 }, [{ type: "lose" }]),
        ],
        path: ["winGoals"],
      },
    ],
  },
  {
    code: "no_lose_path",
    accepts: [
      {
        name: "no lose goal, but a rule with a lose action",
        edits: [
          [["loseGoals"], []],
          RULE_AT_1({ type: "counter_reached", counter: "score", value: 5 }, [{ type: "lose" }]),
        ],
      },
    ],
    rejects: [
      {
        name: "no lose goal and no lose action",
        edits: [[["loseGoals"], []]],
        path: ["loseGoals"],
      },
      {
        name: "no lose goal, and only a win action",
        edits: [
          [["loseGoals"], []],
          RULE_AT_1({ type: "counter_reached", counter: "score", value: 5 }, [{ type: "win" }]),
        ],
        path: ["loseGoals"],
      },
    ],
  },
  // ----- Versions -----
  {
    code: "bad_schema_version",
    accepts: [{ name: "schemaVersion 1", edits: [[["schemaVersion"], 1]] }],
    rejects: [
      { name: "0", edits: [[["schemaVersion"], 0]], path: ["schemaVersion"] },
      { name: "-3", edits: [[["schemaVersion"], -3]], path: ["schemaVersion"] },
      { name: "1.5", edits: [[["schemaVersion"], 1.5]], path: ["schemaVersion"] },
    ],
  },
  {
    code: "newer_schema_version",
    accepts: [{ name: "the current schema version", edits: [] }],
    rejects: [
      { name: "schemaVersion 2", edits: [[["schemaVersion"], 2]], path: ["schemaVersion"] },
    ],
  },
  {
    code: "bad_engine_version",
    accepts: [{ name: "engineVersion 1", edits: [[["engineVersion"], 1]] }],
    rejects: [
      { name: "0", edits: [[["engineVersion"], 0]], path: ["engineVersion"] },
      { name: "1.5", edits: [[["engineVersion"], 1.5]], path: ["engineVersion"] },
    ],
  },
  {
    code: "newer_engine_version",
    accepts: [{ name: "the current engine version", edits: [] }],
    rejects: [
      { name: "engineVersion 2", edits: [[["engineVersion"], 2]], path: ["engineVersion"] },
    ],
  },
];

describe("validateRecipe: the base fixture", () => {
  it("accepts the hand-written recipe", () => {
    expectAccepted(structuredClone(BASE));
  });
});

describe.each(CASES)("validateRecipe: $code", ({ code, accepts, rejects }) => {
  it.each(accepts)("accepts $name", ({ edits }) => {
    expectAccepted(build(edits));
  });
  it.each(rejects)("rejects $name", ({ edits, path, exact }) => {
    const input = build(edits);
    expectRejected(input, code, path, exact ?? true);
    expectWellFormed(errorsOf(input));
  });
});

describe("validateRecipe: version gate (R4.17)", () => {
  it("a newer schemaVersion returns exactly one error, even with other faults", () => {
    const input = build([
      [["schemaVersion"], 2],
      [["bogus_key"], 1],
      [["player", "artSlot"], "no_art"],
    ]);
    expect(errorsOf(input)).toEqual([{ code: "newer_schema_version", path: ["schemaVersion"] }]);
  });
  it("a newer engineVersion returns exactly one error", () => {
    const input = build([
      [["engineVersion"], 2],
      [["bogus_key"], 1],
    ]);
    expect(errorsOf(input)).toEqual([{ code: "newer_engine_version", path: ["engineVersion"] }]);
  });
  it("when both versions are newer, schemaVersion is reported first and alone", () => {
    const input = build([
      [["schemaVersion"], 2],
      [["engineVersion"], 2],
    ]);
    expect(errorsOf(input)).toEqual([{ code: "newer_schema_version", path: ["schemaVersion"] }]);
  });
});

describe("validateRecipe: shape errors (R4.3)", () => {
  it("rejects input that is not an object with wrong_type at the root", () => {
    for (const v of [null, 5, "recipe", true, []]) {
      expect(hasError(errorsOf(v), "wrong_type", []), String(v)).toBe(true);
    }
  });
  it.each([
    ["the root", [] as Path],
    ["player", ["player"] as Path],
    ["a level start", ["levels", 0, "start"] as Path],
  ])("reports an extra key of %s as unknown_key at the object path", (_name, at) => {
    const input = build([[[...at, "extra_thing"], 1]]);
    expect(hasError(errorsOf(input), "unknown_key", at)).toBe(true);
  });
  it("never copies the name of an unknown key into an error", () => {
    const input = build([[["Evil Key!"], 1]]);
    expect(JSON.stringify(errorsOf(input))).not.toContain("Evil");
    expect(hasError(errorsOf(input), "unknown_key", [])).toBe(true);
  });
  it.each([[["title"]], [["player", "walkSpeed"]], [["levels", 0, "start", "x"]]] as [Path][])(
    "reports a missing key at %j as missing_key at the object plus the field",
    (path) => {
      expect(hasError(errorsOf(omit(path)), "missing_key", path)).toBe(true);
    },
  );
  it.each([
    ["player", ["player"] as Path, "x"],
    ["entityDefs", ["entityDefs"] as Path, {}],
    ["world.wrap", ["world", "wrap"] as Path, 1],
  ])("reports a value of the wrong type at %s as wrong_type", (_name, at, value) => {
    expect(hasError(errorsOf(build([[at, value]])), "wrong_type", at)).toBe(true);
  });
  it("reports own keys named __proto__, constructor, and prototype as unknown_key", () => {
    const injected = JSON.parse(`{"__proto__":{"x":1},${JSON.stringify(BASE).slice(1)}`);
    expect(Object.keys(injected)).toContain("__proto__");
    expect(hasError(errorsOf(injected), "unknown_key", [])).toBe(true);
    for (const key of ["constructor", "prototype"]) {
      expect(hasError(errorsOf(build([[[key], {}]])), "unknown_key", []), key).toBe(true);
    }
  });
});

describe("validateRecipe: limits (R3.2)", () => {
  it("a title one character over the limit gives its limit code at the field", () => {
    const input = build([[["title"], "A".repeat(SCHEMA_LIMITS.titleLengthMax + 1)]]);
    expect(hasError(errorsOf(input), LIMIT_CODES.titleLengthMax, ["title"])).toBe(true);
  });
  it("a title at the limit is accepted", () => {
    expectAccepted(build([[["title"], "A".repeat(SCHEMA_LIMITS.titleLengthMax)]]));
  });
});

describe("validateRecipe: stages (design 'Validation algorithm')", () => {
  it("returns only the Zod-stage errors when a semantic fault is also present", () => {
    const errors = errorsOf(
      build([
        [["bogus_key"], 1],
        [["player", "artSlot"], "no_art"],
      ]),
    );
    expect(hasError(errors, "unknown_key", [])).toBe(true);
    expect(errors.some((e) => e.code === "unknown_reference")).toBe(false);
  });
  it("returns only the first tile map fault of a level when the row count is wrong", () => {
    const errors = errorsOf(
      build([
        [
          ["levels", 0, "rows"],
          ["...#....", "........", "........"],
        ],
      ]),
    );
    expect(hasError(errors, "tile_map_size", ["levels", 0, "rows"])).toBe(true);
    expect(errors.some((e) => e.code === "tile_map_cell")).toBe(false);
    expect(errors.some((e) => e.code === "tile_map_size" && e.path.length === 4)).toBe(false);
  });
  it("reports only the first row with a wrong length", () => {
    const errors = errorsOf(
      build([
        [["levels", 0, "rows", 1], "......."],
        [["levels", 0, "rows", 3], "........."],
      ]),
    );
    expect(hasError(errors, "tile_map_size", ["levels", 0, "rows", 1])).toBe(true);
    expect(hasError(errors, "tile_map_size", ["levels", 0, "rows", 3])).toBe(false);
  });
  it("reports only the first row holding a character outside the legend", () => {
    const errors = errorsOf(
      build([
        [["levels", 0, "rows", 1], "...#...."],
        [["levels", 0, "rows", 3], "...#...."],
      ]),
    );
    expect(hasError(errors, "tile_map_cell", ["levels", 0, "rows", 1])).toBe(true);
    expect(hasError(errors, "tile_map_cell", ["levels", 0, "rows", 3])).toBe(false);
  });
  it("does not report shoot_needs_projectile when projectileDef names something bad", () => {
    for (const name of ["star_coin", "nothing_here"]) {
      const errors = errorsOf(build([...SHOOT_EDITS, [["player", "projectileDef"], name]]));
      expect(errors.length, name).toBeGreaterThan(0);
      expect(
        errors.some((e) => e.code === "shoot_needs_projectile"),
        name,
      ).toBe(false);
    }
  });
});

// ----- unsupported_for_engine: the validator reads SUPPORT_MATRIX[recipe.engine] -----

describe("validateRecipe: unsupported_for_engine (R4.6)", () => {
  afterEach(() => {
    vi.doUnmock("./vocabulary");
    vi.resetModules();
  });

  // Loads a fresh validator whose support matrix lacks one id of one category.
  async function validatorWithout(category: string, id: string) {
    vi.resetModules();
    vi.doMock("./vocabulary", async (importOriginal) => {
      const actual = await importOriginal<typeof import("./vocabulary")>();
      const row = actual.SUPPORT_MATRIX.arcade as unknown as Record<string, readonly string[]>;
      const narrowed = { ...row, [category]: (row[category] ?? []).filter((x) => x !== id) };
      return { ...actual, SUPPORT_MATRIX: { arcade: narrowed } };
    });
    return (await import("./validate")).validateRecipe;
  }
  const errorsWith = (validate: typeof validateRecipe, input: unknown): readonly Found[] => {
    const r = validate(input, CTX);
    return r.ok ? [] : r.error;
  };

  it.each([
    ["triggers", "touch", ["rules", 0]],
    ["actions", "play_sound", ["rules", 0]],
    ["behaviors", "patrol", ["entityDefs", 0]],
    ["entityKinds", "coin", ["entityDefs", 1]],
    ["abilities", "jump", ["player"]],
    ["goals", "collect_all", ["winGoals", 0]],
  ] as [string, string, Path][])(
    "rejects a recipe that uses %s id %s",
    async (category, id, at) => {
      const validate = await validatorWithout(category, id);
      const errors = errorsWith(validate, structuredClone(BASE));
      expect(hasError(errors, "unsupported_for_engine", at, false), JSON.stringify(errors)).toBe(
        true,
      );
    },
  );

  it("accepts a recipe when the engine lacks only ids the recipe does not use", async () => {
    const validate = await validatorWithout("actions", "screen_shake");
    expect(errorsWith(validate, structuredClone(BASE))).toEqual([]);
    const other = await validatorWithout("behaviors", "flee");
    expect(errorsWith(other, structuredClone(BASE))).toEqual([]);
  });
});

// ----- size gate (R4.16) -----

describe("validateRecipe: size gate", () => {
  const sized = (decompressed: () => unknown, encoded: () => unknown): EditContext => ({
    ...CTX,
    sizeFns: {
      decompressed: decompressed as () => number,
      encoded: encoded as () => number,
    },
  });
  const sizes = (d: unknown, e: unknown) =>
    sized(
      () => d,
      () => e,
    );

  it("accepts sizes exactly at both limits and size 0", () => {
    const at = sizes(SCHEMA_LIMITS.cartridgeDecompressedMax, SCHEMA_LIMITS.cartridgeCompressedMax);
    expect(run(structuredClone(BASE), at).ok).toBe(true);
    expect(run(structuredClone(BASE), sizes(0, 0)).ok).toBe(true);
  });
  it("rejects a decompressed size one over with decompressed_too_large at the root", () => {
    const ctx = sizes(SCHEMA_LIMITS.cartridgeDecompressedMax + 1, 10);
    expect(errorsOf(structuredClone(BASE), ctx)).toContainEqual({
      code: "decompressed_too_large",
      path: [],
    });
  });
  it("rejects an encoded size one over with encoded_too_large at the root", () => {
    const ctx = sizes(10, SCHEMA_LIMITS.cartridgeCompressedMax + 1);
    expect(errorsOf(structuredClone(BASE), ctx)).toContainEqual({
      code: "encoded_too_large",
      path: [],
    });
  });
  it.each([
    [
      "throws",
      () =>
        sized(
          () => {
            throw new Error("boom");
          },
          () => 1,
        ),
    ],
    [
      "encoded throws",
      () =>
        sized(
          () => 1,
          () => {
            throw new Error("boom");
          },
        ),
    ],
    ["returns NaN", () => sizes(Number.NaN, 1)],
    ["returns a negative number", () => sizes(-1, 1)],
    ["returns a fraction", () => sizes(1, 1.5)],
    ["returns Infinity", () => sizes(Number.POSITIVE_INFINITY, 1)],
    ["returns a string", () => sizes("5", 1)],
    ["returns undefined", () => sizes(1, undefined)],
  ] as [string, () => EditContext][])(
    "rejects a size function that %s with size_function_failed",
    (_name, make) => {
      expect(errorsOf(structuredClone(BASE), make())).toContainEqual({
        code: "size_function_failed",
        path: [],
      });
    },
  );
  it("calls both size functions with the input once every earlier stage passed", () => {
    const decompressed = vi.fn(() => 10);
    const encoded = vi.fn(() => 10);
    const input = structuredClone(BASE);
    expect(run(input, { ...CTX, sizeFns: { decompressed, encoded } }).ok).toBe(true);
    expect(decompressed).toHaveBeenCalledWith(input);
    expect(encoded).toHaveBeenCalledWith(input);
  });
  it.each([
    ["input that is not an object", () => null],
    ["undefined", () => undefined],
    ["a newer schema version", () => build([[["schemaVersion"], 2]])],
    ["an extra key", () => build([[["bogus_key"], 1]])],
    ["an unknown reference", () => build([[["player", "artSlot"], "no_art"]])],
    ["an ending fault", () => build([[["winGoals"], []]])],
  ] as [string, () => unknown][])("never calls a size function for %s", (_name, make) => {
    const decompressed = vi.fn(() => 10);
    const encoded = vi.fn(() => 10);
    expect(run(make(), { ...CTX, sizeFns: { decompressed, encoded } }).ok).toBe(false);
    expect(decompressed).not.toHaveBeenCalled();
    expect(encoded).not.toHaveBeenCalled();
  });
});

// ----- console bank counts (R3.3, D-83) -----

describe("validateRecipe: console bank counts (D-83)", () => {
  const withAssets = (extra: readonly Json[], more: readonly Edit[] = []) =>
    build([[["assets"], [...structuredClone(BASE.assets), ...extra]], ...more]);
  const tiles = (n: number) => many(n, (i) => tileAsset(`tile_${i}`));
  const sfxs = (n: number) => many(n, (i) => sfxAsset(`sfx_${i}`));
  const songs = (n: number) => many(n, (i) => musicAsset(`song_${i}`));
  const presetSlots = (...presets: string[]): Edit[] =>
    presets.map((preset, i) => [
      ["audioSlots", 2 + i],
      { id: `preset_slot_${i}`, asset: null, preset },
    ]);

  it("the three bank codes are in ERROR_CODES (D-83)", () => {
    for (const code of ["limit_tile_bank_max", "limit_sfx_bank_max", "limit_music_bank_max"]) {
      expect(ERROR_CODES as readonly string[], code).toContain(code);
    }
  });
  it("the bank codes are not schema limits", () => {
    expect(Object.keys(SCHEMA_LIMITS)).toHaveLength(32);
  });

  // The base recipe holds 2 tiles, 1 sound effect, and 1 music pattern.
  it("accepts 256 tiles", () => {
    expectAccepted(withAssets(tiles(254)));
  });
  it("rejects 257 tiles with limit_tile_bank_max at assets", () => {
    expectRejected(withAssets(tiles(255)), "limit_tile_bank_max", ["assets"], false);
  });
  it("accepts 32 sound effect assets", () => {
    expectAccepted(withAssets(sfxs(31)));
  });
  it("rejects 33 sound effect assets with limit_sfx_bank_max at assets", () => {
    expectRejected(withAssets(sfxs(32)), "limit_sfx_bank_max", ["assets"], false);
  });
  it("counts the distinct presets of audio slots as sound effects", () => {
    expectRejected(withAssets(sfxs(31), presetSlots("hit")), "limit_sfx_bank_max", [], false);
    expectRejected(
      withAssets(sfxs(30), presetSlots("hit", "jump")),
      "limit_sfx_bank_max",
      [],
      false,
    );
  });
  it("counts a preset named by two audio slots once", () => {
    expectAccepted(withAssets(sfxs(30), presetSlots("hit", "hit")));
  });
  it("accepts 8 music patterns", () => {
    expectAccepted(withAssets(songs(7)));
  });
  it("rejects 9 music patterns with limit_music_bank_max at assets", () => {
    expectRejected(withAssets(songs(8)), "limit_music_bank_max", ["assets"], false);
  });

  // Distinct flags are a count the schema cannot see (design stage 4).
  const flagRules = (distinct: number, copies = 1): Edit[] => {
    const actions = many(distinct * copies, (i) => ({
      type: "set_flag",
      flag: `flag_${i % distinct}`,
      value: true,
    }));
    const rules: Edit[] = [];
    for (let r = 0; r * 8 < actions.length; r++) {
      rules.push([
        ["rules", 1 + r],
        rule(`flag_rule_${r}`, { type: "game_start" }, actions.slice(r * 8, r * 8 + 8)),
      ]);
    }
    return rules;
  };
  it("accepts 32 distinct flags, and many uses of the same few flags", () => {
    expectAccepted(build(flagRules(SCHEMA_LIMITS.flagsMax)));
    expectAccepted(build(flagRules(3, 10)));
  });
  it("rejects 33 distinct flags with limit_flags_max", () => {
    expectRejected(build(flagRules(SCHEMA_LIMITS.flagsMax + 1)), LIMIT_CODES.flagsMax, [], false);
  });
});

// ----- hostile values (R4.1, R4.14, R4.15) -----

describe("validateRecipe: hostile values", () => {
  const holes = (() => {
    const sparse = structuredClone(BASE.entityDefs) as unknown[];
    delete sparse[1];
    return sparse;
  })();
  class Walker {
    gravity = 32;
    wrap = false;
  }
  // Edits go through setAt on a clone of the base, because structuredClone would throw on a
  // function or symbol and would drop a prototype.
  const at = (path: Path, value: unknown) => setAt(structuredClone(BASE), path, value);
  const HOSTILE: readonly [string, () => unknown][] = [
    ["undefined", () => undefined],
    ["a function", () => () => 1],
    ["a symbol", () => Symbol("s")],
    ["a BigInt", () => 10n],
    ["a nested undefined", () => at(["title"], undefined)],
    ["a nested function", () => at(["world", "wrap"], () => true)],
    ["a nested symbol", () => at(["title"], Symbol("t"))],
    ["a nested BigInt", () => at(["counters", 0, "max"], 10n)],
    ["an array with holes", () => at(["entityDefs"], holes)],
    [
      "an object with another prototype",
      () => at(["world"], Object.assign(Object.create({ a: 1 }), BASE.world)),
    ],
    ["a class instance", () => at(["world"], new Walker())],
    ["NaN", () => at(["player", "health"], Number.NaN)],
    ["Infinity", () => at(["player", "health"], Number.POSITIVE_INFINITY)],
    ["negative zero", () => at(["player", "walkSpeed"], -0)],
    ["a numeric string", () => at(["player", "health"], "3")],
    ["a Date", () => at(["world"], new Date(0))],
  ];

  it.each(HOSTILE)("rejects %s without throwing", (_name, make) => {
    const outcome = attempt(make());
    expect(outcome.threw).toBe(false);
    expect(outcome.ok).toBe(false);
    expectWellFormed(outcome.errors);
  });

  // A proxy over an array of the given length that throws when any element is read.
  function unreadable(length: number): unknown[] {
    const isIndex = (key: string | symbol) => typeof key === "string" && /^\d+$/.test(key);
    const fail = (key: string | symbol): never => {
      throw new Error(`element ${String(key)} was read`);
    };
    return new Proxy(new Array(length), {
      get(target, key, receiver) {
        return isIndex(key) ? fail(key) : Reflect.get(target, key, receiver);
      },
      has(target, key) {
        return isIndex(key) ? fail(key) : Reflect.has(target, key);
      },
      getOwnPropertyDescriptor(target, key) {
        return isIndex(key) ? fail(key) : Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
  }
  const LONG: [Path, number, string][] = [
    [["entityDefs"], SCHEMA_LIMITS.entityDefsMax + 1, LIMIT_CODES.entityDefsMax],
    [["rules"], SCHEMA_LIMITS.rulesMax + 1, LIMIT_CODES.rulesMax],
    [["levels"], SCHEMA_LIMITS.levelsMax + 1, LIMIT_CODES.levelsMax],
    [["artSlots"], SCHEMA_LIMITS.artSlotsMax + 1, LIMIT_CODES.artSlotsMax],
    [["audioSlots"], SCHEMA_LIMITS.audioSlotsMax + 1, LIMIT_CODES.audioSlotsMax],
    [["counters"], SCHEMA_LIMITS.countersMax + 1, LIMIT_CODES.countersMax],
    [["winGoals"], SCHEMA_LIMITS.goalsMax + 1, LIMIT_CODES.goalsMax],
    [["startingItems"], SCHEMA_LIMITS.inventorySlots + 1, LIMIT_CODES.inventorySlots],
    [
      ["levels", 0, "placements"],
      SCHEMA_LIMITS.placementsPerLevelMax + 1,
      LIMIT_CODES.placementsPerLevelMax,
    ],
  ];
  it.each(LONG)(
    "rejects an over-long array at %j without reading an element",
    (path, length, code) => {
      const outcome = attempt(setAt(structuredClone(BASE), path, unreadable(length)));
      expect(outcome.threw).toBe(false);
      expect(outcome.ok).toBe(false);
      expect(hasError(outcome.errors, code, path)).toBe(true);
    },
  );
});

// ----- result shape, purity, determinism -----

describe("validateRecipe: result", () => {
  it("returns { ok: true, value } holding the input object itself (D-82, R4.2)", () => {
    const input = structuredClone(BASE);
    const r = run(input);
    expect(Object.keys(r).sort()).toEqual(["ok", "value"]);
    expect(r.ok && r.value).toBe(input);
    expect(r.ok && r.value).toEqual(BASE);
  });
  it("returns the parsed object itself after a JSON round trip, equal to the input", () => {
    const input = JSON.parse(JSON.stringify(BASE)) as unknown;
    const r = run(input);
    expect(r.ok && r.value).toBe(input);
    expect(r.ok && r.value).toEqual(BASE);
  });
  it("returns { ok: false, error } with an array of entries on failure, and no recipe key", () => {
    const r = run(build([[["title"], ""]]));
    expect(Object.keys(r).sort()).toEqual(["error", "ok"]);
    expect(!r.ok && Array.isArray(r.error)).toBe(true);
    expect("recipe" in r).toBe(false);
    expect("errors" in r).toBe(false);
  });
  it("does not modify the input, even when it is deeply frozen", () => {
    const good = deepFreeze(structuredClone(BASE));
    expect(run(good).ok).toBe(true);
    const bad = deepFreeze(build([[["player", "artSlot"], "no_art"]]));
    const before = JSON.stringify(bad);
    expect(run(bad).ok).toBe(false);
    expect(JSON.stringify(bad)).toBe(before);
  });
  it("gives the same entries in the same order for the same input", () => {
    const messy = build([
      [["player", "artSlot"], "no_art"],
      [["entityDefs", 1, "reward", "counter"], "no_counter"],
      [["levels", 0, "placements", 0, "def"], "no_def"],
      [["entityDefs", 2], entityDef({ id: "star_coin" })],
      [["winGoals"], []],
    ]);
    const first = errorsOf(messy);
    expect(first.length).toBeGreaterThan(1);
    expect(errorsOf(messy)).toEqual(first);
    expect(JSON.stringify(errorsOf(structuredClone(messy)))).toBe(JSON.stringify(first));
    const zodStage = build([
      [["bogus_key"], 1],
      [["player", "health"], 0],
      [["title"], ""],
    ]);
    const zodFirst = errorsOf(zodStage);
    expect(zodFirst.length).toBeGreaterThan(1);
    expect(JSON.stringify(errorsOf(structuredClone(zodStage)))).toBe(JSON.stringify(zodFirst));
  });
});
