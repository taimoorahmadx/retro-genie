// Pins the Zod recipe schema: one hand-written minimal valid recipe, then strict-object checks
// on every object, every numeric limit at its bound and one above, and the console data
// formats. Art slot frame sizes are checked by the validator (task 3.2), not here.
// Goals are discriminated on `type`, like triggers, actions, and behaviors. Sound assets are the
// console Sfx and MusicPattern fields next to `id` and `kind`.
// Spec: game-schema-and-template-system, task 3.1. Requirements 2.1 to 2.18, 3.4, 3.7, 3.8.
import { readFileSync } from "node:fs";
import type { MusicPattern, Sfx } from "@retrogenie/console";
import { LIMITS } from "@retrogenie/console";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import { LIMIT_CODES, SCHEMA_LIMITS } from "./limits";
import { type Recipe, RecipeSchema } from "./recipe";
import {
  ABILITIES,
  CONTROL_STYLES,
  ENTITY_KINDS,
  LABEL_STYLE_IDS,
  PALETTE_IDS,
  ROLES,
} from "./vocabulary";

type Path = readonly (string | number)[];
type Edit = readonly [Path, unknown];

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

const MINIMAL: Recipe = {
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

// Indexes into MINIMAL.assets for the sound tests.
const SFX_AT = ["assets", 2] as const;
const MUSIC_AT = ["assets", 3] as const;

function setAt(root: unknown, path: Path, value: unknown): unknown {
  if (path.length === 0) {
    return value;
  }
  const [head, ...rest] = path as [string | number, ...(string | number)[]];
  const copy: unknown = Array.isArray(root) ? [...root] : { ...(root as object) };
  (copy as Record<string | number, unknown>)[head] = setAt(
    (root as Record<string | number, unknown>)[head],
    rest,
    value,
  );
  return copy;
}
function getAt(root: unknown, path: Path): unknown {
  let node = root;
  for (const key of path) {
    node = (node as Record<string | number, unknown>)[key];
  }
  return node;
}
function mutated(edits: readonly Edit[]): unknown {
  let root: unknown = structuredClone(MINIMAL);
  for (const [path, value] of edits) {
    root = setAt(root, path, structuredClone(value));
  }
  return root;
}
function issuesOf(input: unknown) {
  const r = RecipeSchema.safeParse(input);
  return r.success ? [] : r.error.issues;
}
function startsWith(path: readonly PropertyKey[], prefix: Path): boolean {
  return prefix.length <= path.length && prefix.every((seg, i) => path[i] === seg);
}
function sameAs(path: readonly PropertyKey[], other: Path): boolean {
  return path.length === other.length && startsWith(path, other);
}
function accepted(input: unknown): boolean {
  return RecipeSchema.safeParse(input).success;
}
// A rejection that points at (or below) `at`, so a failure cannot hide behind an unrelated one.
function rejectedAt(input: unknown, at: Path): boolean {
  return issuesOf(input).some((i) => startsWith(i.path, at));
}
function rejectedWith(input: unknown, at: Path, code: string): boolean {
  return issuesOf(input).some((i) => sameAs(i.path, at) && i.message === code);
}

interface Node {
  readonly path: Path;
  readonly value: unknown;
}
function walk(value: unknown, path: Path, out: Node[]): Node[] {
  out.push({ path, value });
  if (Array.isArray(value)) {
    value.forEach((v, i) => {
      walk(v, [...path, i], out);
    });
  } else if (value !== null && typeof value === "object") {
    for (const key of Object.keys(value)) {
      walk((value as Record<string, unknown>)[key], [...path, key], out);
    }
  }
  return out;
}
const NODES = walk(MINIMAL, [], []);
const label = (path: Path) => (path.length === 0 ? "(root)" : path.join("."));

describe("RecipeSchema: the minimal recipe", () => {
  it("parses, and the result holds every value exactly as given (3.8)", () => {
    const r = RecipeSchema.safeParse(structuredClone(MINIMAL));
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data).toEqual(MINIMAL);
    }
  });
  it("parses after a JSON round trip", () => {
    expect(accepted(JSON.parse(JSON.stringify(MINIMAL)))).toBe(true);
  });
  it("does not modify the input", () => {
    const input = structuredClone(MINIMAL);
    RecipeSchema.safeParse(input);
    expect(input).toEqual(MINIMAL);
  });
  it("rejects values that are not objects", () => {
    for (const v of [null, undefined, [], "recipe", 7, true]) {
      expect(accepted(v), String(v)).toBe(false);
    }
  });
});

describe("RecipeSchema: derived types (2.1)", () => {
  it("Recipe is the schema's own type, the same for input and output", () => {
    expectTypeOf<z.input<typeof RecipeSchema>>().toEqualTypeOf<Recipe>();
    expectTypeOf<z.output<typeof RecipeSchema>>().toEqualTypeOf<Recipe>();
    expect(true).toBe(true);
  });
  it("recipe.ts holds no hand-written recipe type or interface", () => {
    const source = readFileSync(new URL("./recipe.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/\binterface\s+Recipe\b/);
    expect(source).toMatch(/export\s+type\s+Recipe\s*=\s*z\.(infer|input|output)</);
  });
  it("sound assets type-check as the console Sfx and MusicPattern types (2.18)", () => {
    type RecipeAsset = Recipe["assets"][number];
    const toSfx = (a: Extract<RecipeAsset, { kind: "sfx" }>): Sfx => a;
    const toMusic = (a: Extract<RecipeAsset, { kind: "music" }>): MusicPattern => a;
    expect(typeof toSfx).toBe("function");
    expect(typeof toMusic).toBe("function");
  });
});

describe("RecipeSchema: every object is strict (2.2, 2.6, 2.7, 4.3)", () => {
  const objects = NODES.filter(
    (n) => n.value !== null && typeof n.value === "object" && !Array.isArray(n.value),
  );
  it("covers a meaningful number of objects", () => {
    expect(objects.length).toBeGreaterThan(40);
  });
  it("rejects an extra key on every object", () => {
    for (const { path } of objects) {
      const input = setAt(structuredClone(MINIMAL), [...path, "extraKey"], 1);
      expect(rejectedAt(input, path), `extra key at ${label(path)}`).toBe(true);
    }
  });
  it("rejects a missing key on every object, at the path of that object", () => {
    for (const { path, value } of objects) {
      for (const key of Object.keys(value as object)) {
        const copy = { ...(value as Record<string, unknown>) };
        delete copy[key];
        const input = setAt(structuredClone(MINIMAL), path, copy);
        expect(rejectedAt(input, path), `missing ${key} at ${label(path)}`).toBe(true);
      }
    }
  });
  it("rejects an own __proto__ key at the top level and in nested objects", () => {
    for (const path of [[], ["player"], ["world"], ["skin"], ["levels", 0, "start"]] as Path[]) {
      const target = { ...(getAt(MINIMAL, path) as object) };
      Object.defineProperty(target, "__proto__", {
        value: { polluted: true },
        enumerable: true,
        configurable: true,
        writable: true,
      });
      const input = setAt(structuredClone(MINIMAL), path, target);
      expect(accepted(input), `__proto__ at ${label(path)}`).toBe(false);
    }
  });
});

describe("RecipeSchema: wrong types are rejected everywhere (3.4)", () => {
  it("rejects an object in place of every value, including null and arrays", () => {
    for (const { path } of NODES) {
      const input = setAt(structuredClone(MINIMAL), path, { notAField: true });
      expect(accepted(input), `object at ${label(path)}`).toBe(false);
    }
  });
  it("rejects another primitive type in place of every string, number, and boolean", () => {
    for (const { path, value } of NODES) {
      const swap =
        typeof value === "string"
          ? 7
          : typeof value === "number"
            ? String(value)
            : typeof value === "boolean"
              ? 1
              : undefined;
      if (swap === undefined) {
        continue;
      }
      const input = setAt(structuredClone(MINIMAL), path, swap);
      expect(accepted(input), `${typeof swap} at ${label(path)}`).toBe(false);
    }
  });
  it("rejects an array in place of every string and number", () => {
    for (const { path, value } of NODES) {
      if (typeof value === "string" || typeof value === "number") {
        expect(accepted(setAt(structuredClone(MINIMAL), path, [])), label(path)).toBe(false);
      }
    }
  });
});

describe("RecipeSchema: enums", () => {
  const cases: { name: string; path: Path; good: readonly unknown[]; bad: unknown }[] = [
    { name: "engine", path: ["engine"], good: ["arcade"], bad: "platformer" },
    { name: "control", path: ["player", "control"], good: CONTROL_STYLES, bad: "swim" },
    { name: "entity kind", path: ["entityDefs", 0, "kind"], good: ENTITY_KINDS, bad: "dragon" },
    { name: "role", path: ["entityDefs", 0, "role"], good: ROLES, bad: "friendly" },
    { name: "palette", path: ["skin", "palette"], good: PALETTE_IDS, bad: "neon_pink" },
    { name: "label style", path: ["skin", "labelStyle"], good: LABEL_STYLE_IDS, bad: "shiny" },
    { name: "player size", path: ["player", "size"], good: [8, 16], bad: 12 },
    { name: "entity size", path: ["entityDefs", 0, "size"], good: [8, 16], bad: 12 },
  ];
  for (const c of cases) {
    it(`${c.name}: accepts every listed value and rejects an unknown one`, () => {
      for (const g of c.good) {
        expect(accepted(mutated([[c.path, g]])), `${c.name} ${String(g)}`).toBe(true);
      }
      expect(rejectedAt(mutated([[c.path, c.bad]]), c.path)).toBe(true);
    });
  }
  it("accepts each ability in the abilities list and rejects an unknown one", () => {
    for (const a of ABILITIES) {
      expect(accepted(mutated([[["player", "abilities"], [a]]])), a).toBe(true);
    }
    expect(accepted(mutated([[["player", "abilities"], ["fly"]]]))).toBe(false);
  });
  it("accepts the player's projectileDef as an id or null, and rejects other values", () => {
    expect(accepted(mutated([[["player", "projectileDef"], "bolt"]]))).toBe(true);
    expect(accepted(mutated([[["player", "projectileDef"], 5]]))).toBe(false);
    expect(accepted(mutated([[["player", "projectileDef"], "Bad Id"]]))).toBe(false);
  });
  it("accepts a reward as null or { counter, amount } and rejects a partial reward", () => {
    const at = ["entityDefs", 1, "reward"] as const;
    expect(accepted(mutated([[at, null]]))).toBe(true);
    expect(accepted(mutated([[at, { counter: "score" }]]))).toBe(false);
    expect(accepted(mutated([[at, { amount: 3 }]]))).toBe(false);
  });
});

// ----- ids -----
describe("RecipeSchema: id fields use the id rule (3.6)", () => {
  const idPaths: Path[] = [
    ["player", "artSlot"],
    ["entityDefs", 0, "id"],
    ["entityDefs", 0, "artSlot"],
    ["entityDefs", 1, "reward", "counter"],
    ["rules", 0, "id"],
    ["rules", 0, "actions", 0, "counter"],
    ["rules", 0, "actions", 1, "slot"],
    ["rules", 0, "trigger", "b", "def"],
    ["counters", 0, "id"],
    ["levels", 0, "id"],
    ["levels", 0, "legend", 0, "tile"],
    ["levels", 0, "areas", 0, "id"],
    ["levels", 0, "placements", 0, "id"],
    ["levels", 0, "placements", 0, "def"],
    ["levels", 0, "spawners", 0, "id"],
    ["levels", 0, "spawners", 0, "def"],
    ["assets", 0, "id"],
    ["artSlots", 0, "id"],
    ["artSlots", 0, "frames", 0, 0],
    ["audioSlots", 0, "id"],
    ["audioSlots", 0, "asset"],
  ];
  for (const path of idPaths) {
    it(`${label(path)}: 24 characters pass, uppercase and 25 characters fail`, () => {
      expect(accepted(mutated([[path, "a".repeat(SCHEMA_LIMITS.idLengthMax)]]))).toBe(true);
      expect(rejectedWith(mutated([[path, "Bad"]]), path, "bad_id")).toBe(true);
      expect(rejectedWith(mutated([[path, "a_"]]), path, "bad_id")).toBe(true);
      expect(
        rejectedWith(
          mutated([[path, "a".repeat(SCHEMA_LIMITS.idLengthMax + 1)]]),
          path,
          LIMIT_CODES.idLengthMax,
        ),
      ).toBe(true);
    });
  }
  it("startingItems holds ids, and templateId follows the template id rule", () => {
    expect(accepted(mutated([[["startingItems"], ["star_coin"]]]))).toBe(true);
    expect(accepted(mutated([[["startingItems"], ["Star"]]]))).toBe(false);
    expect(accepted(mutated([[["templateId"], "a"]]))).toBe(true);
    expect(
      rejectedWith(mutated([[["templateId"], "Test_Recipe"]]), ["templateId"], "bad_template_id"),
    ).toBe(true);
  });
});

// ----- text -----
describe("RecipeSchema: text fields (3.7)", () => {
  const fields: { name: string; path: Path; max: number; code: string; base?: Edit[] }[] = [
    {
      name: "title",
      path: ["title"],
      max: SCHEMA_LIMITS.titleLengthMax,
      code: LIMIT_CODES.titleLengthMax,
    },
    {
      name: "counter label",
      path: ["counters", 0, "label"],
      max: SCHEMA_LIMITS.counterLabelMax,
      code: LIMIT_CODES.counterLabelMax,
    },
    {
      name: "show_text text",
      path: ["rules", 0, "actions", 0, "text"],
      max: SCHEMA_LIMITS.textLengthMax,
      code: LIMIT_CODES.textLengthMax,
      base: [[["rules", 0, "actions", 0], { type: "show_text", text: "BOO" }]],
    },
  ];
  for (const f of fields) {
    it(`${f.name}: accepts 1 and ${f.max} characters, rejects empty, over-long, and non-glyph`, () => {
      const base = f.base ?? [];
      expect(accepted(mutated([...base, [f.path, "a"]]))).toBe(true);
      expect(accepted(mutated([...base, [f.path, "a".repeat(f.max)]]))).toBe(true);
      expect(
        rejectedWith(mutated([...base, [f.path, "a".repeat(f.max + 1)]]), f.path, f.code),
      ).toBe(true);
      expect(rejectedWith(mutated([...base, [f.path, ""]]), f.path, "bad_text")).toBe(true);
      expect(rejectedWith(mutated([...base, [f.path, "\u{1F47B}"]]), f.path, "bad_text")).toBe(
        true,
      );
    });
  }
  it("accepts every printable ASCII character in a title", () => {
    const printable = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i));
    for (let i = 0; i < printable.length; i += 20) {
      const chunk = printable.slice(i, i + 20).join("");
      expect(accepted(mutated([[["title"], chunk]])), chunk).toBe(true);
    }
  });
});

// ----- numbers -----
interface NumRow {
  readonly name: string;
  readonly field: Path;
  readonly min: number;
  readonly max: number;
  // Code expected one above the maximum: a limit code, or out_of_range for fixed-point ranges.
  readonly maxCode?: string;
  readonly base?: readonly Edit[];
}
const OOR = "out_of_range";
const behavior = (b: unknown): readonly Edit[] => [[["entityDefs", 0, "behaviors"], [b]]];
const action = (a: unknown): readonly Edit[] => [[["rules", 0, "actions"], [a]]];
const target = { ref: "player" };
const SELF = { match: "player" };
const bAt = (key: string): Path => ["entityDefs", 0, "behaviors", 0, key];
const aAt = (key: string): Path => ["rules", 0, "actions", 0, key];
const L = SCHEMA_LIMITS;
const NUMBERS: readonly NumRow[] = [
  { name: "world.gravity", field: ["world", "gravity"], min: 0, max: 128, maxCode: OOR },
  {
    name: "player.health",
    field: ["player", "health"],
    min: 1,
    max: L.healthMax,
    maxCode: LIMIT_CODES.healthMax,
  },
  { name: "player.walkSpeed", field: ["player", "walkSpeed"], min: 0, max: 1024, maxCode: OOR },
  { name: "player.runSpeed", field: ["player", "runSpeed"], min: 0, max: 1024, maxCode: OOR },
  {
    name: "player.jumpStrength",
    field: ["player", "jumpStrength"],
    min: 0,
    max: 1536,
    maxCode: OOR,
  },
  {
    name: "player.flapStrength",
    field: ["player", "flapStrength"],
    min: 0,
    max: 1536,
    maxCode: OOR,
  },
  { name: "player.dashSpeed", field: ["player", "dashSpeed"], min: 0, max: 2048, maxCode: OOR },
  {
    name: "player.dashFrames",
    field: ["player", "dashFrames"],
    min: 1,
    max: L.dashFramesMax,
    maxCode: LIMIT_CODES.dashFramesMax,
  },
  {
    name: "player.projectileSpeed",
    field: ["player", "projectileSpeed"],
    min: 0,
    max: 2048,
    maxCode: OOR,
  },
  {
    name: "counter.max",
    field: ["counters", 0, "max"],
    min: 1,
    max: L.scoreMax,
    maxCode: LIMIT_CODES.scoreMax,
  },
  {
    name: "counter.start",
    field: ["counters", 0, "start"],
    min: 0,
    max: L.scoreMax,
    maxCode: LIMIT_CODES.scoreMax,
    base: [[["counters", 0, "max"], L.scoreMax]],
  },
  {
    name: "entity.health",
    field: ["entityDefs", 0, "health"],
    min: 1,
    max: L.healthMax,
    maxCode: LIMIT_CODES.healthMax,
  },
  {
    name: "entity.damage",
    field: ["entityDefs", 0, "damage"],
    min: 0,
    max: L.healthMax,
    maxCode: LIMIT_CODES.healthMax,
  },
  {
    name: "reward.amount",
    field: ["entityDefs", 1, "reward", "amount"],
    min: 0,
    max: L.scoreMax,
    maxCode: LIMIT_CODES.scoreMax,
  },
  // behaviors
  {
    name: "drift.vx",
    field: bAt("vx"),
    min: -2048,
    max: 2048,
    maxCode: OOR,
    base: behavior({ type: "drift", vx: 0, vy: 0 }),
  },
  {
    name: "drift.vy",
    field: bAt("vy"),
    min: -2048,
    max: 2048,
    maxCode: OOR,
    base: behavior({ type: "drift", vx: 0, vy: 0 }),
  },
  { name: "patrol.speed", field: bAt("speed"), min: 0, max: 1024, maxCode: OOR },
  {
    name: "wander.speed",
    field: bAt("speed"),
    min: 0,
    max: 1024,
    maxCode: OOR,
    base: behavior({ type: "wander", speed: 64, everyFrames: 30 }),
  },
  {
    name: "wander.everyFrames",
    field: bAt("everyFrames"),
    min: 1,
    max: L.wanderFramesMax,
    maxCode: LIMIT_CODES.wanderFramesMax,
    base: behavior({ type: "wander", speed: 64, everyFrames: 30 }),
  },
  {
    name: "seek.speed",
    field: bAt("speed"),
    min: 0,
    max: 1024,
    maxCode: OOR,
    base: behavior({ type: "seek", target: SELF, speed: 64 }),
  },
  {
    name: "flee.speed",
    field: bAt("speed"),
    min: 0,
    max: 1024,
    maxCode: OOR,
    base: behavior({ type: "flee", target: SELF, speed: 64 }),
  },
  {
    name: "bounce.vx",
    field: bAt("vx"),
    min: -2048,
    max: 2048,
    maxCode: OOR,
    base: behavior({ type: "bounce", vx: 64, vy: 0 }),
  },
  {
    name: "bounce.vy",
    field: bAt("vy"),
    min: -2048,
    max: 2048,
    maxCode: OOR,
    base: behavior({ type: "bounce", vx: 64, vy: 0 }),
  },
  {
    name: "shoot.everyFrames",
    field: bAt("everyFrames"),
    min: 1,
    max: L.timerFramesMax,
    maxCode: LIMIT_CODES.timerFramesMax,
    base: behavior({ type: "shoot", def: "bolt", everyFrames: 30, dir: "left", speed: 512 }),
  },
  {
    name: "shoot.speed",
    field: bAt("speed"),
    min: 0,
    max: 2048,
    maxCode: OOR,
    base: behavior({ type: "shoot", def: "bolt", everyFrames: 30, dir: "left", speed: 512 }),
  },
  {
    name: "lifetime.frames",
    field: bAt("frames"),
    min: 1,
    max: L.timerFramesMax,
    maxCode: LIMIT_CODES.timerFramesMax,
    base: behavior({ type: "lifetime", frames: 60 }),
  },
  // triggers
  {
    name: "timer.frames",
    field: ["rules", 0, "trigger", "frames"],
    min: 1,
    max: L.timerFramesMax,
    maxCode: LIMIT_CODES.timerFramesMax,
    base: [[["rules", 0, "trigger"], { type: "timer", frames: 60, repeat: true }]],
  },
  {
    name: "counter_reached.value",
    field: ["rules", 0, "trigger", "value"],
    min: 1,
    max: L.scoreMax,
    maxCode: LIMIT_CODES.scoreMax,
    base: [[["rules", 0, "trigger"], { type: "counter_reached", counter: "score", value: 10 }]],
  },
  // actions
  {
    name: "add_counter.amount",
    field: aAt("amount"),
    min: -L.scoreMax,
    max: L.scoreMax,
    maxCode: LIMIT_CODES.scoreMax,
    base: action({ type: "add_counter", counter: "score", amount: 1 }),
  },
  {
    name: "set_counter.value",
    field: aAt("value"),
    min: 0,
    max: L.scoreMax,
    maxCode: LIMIT_CODES.scoreMax,
    base: action({ type: "set_counter", counter: "score", value: 1 }),
  },
  {
    name: "change_health.amount",
    field: aAt("amount"),
    min: -L.healthMax,
    max: L.healthMax,
    maxCode: LIMIT_CODES.healthMax,
    base: action({ type: "change_health", target, amount: -1 }),
  },
  {
    name: "spawn.spreadX",
    field: aAt("spreadX"),
    min: 0,
    max: L.levelWidthMax - 1,
    base: action({ type: "spawn", def: "ghost_enemy", x: 1, y: 1, spreadX: 0 }),
  },
  {
    name: "set_velocity.vx",
    field: aAt("vx"),
    min: -2048,
    max: 2048,
    maxCode: OOR,
    base: action({ type: "set_velocity", target, vx: 0, vy: 0 }),
  },
  {
    name: "set_velocity.vy",
    field: aAt("vy"),
    min: -2048,
    max: 2048,
    maxCode: OOR,
    base: action({ type: "set_velocity", target, vx: 0, vy: 0 }),
  },
  {
    name: "set_gravity.gravity",
    field: aAt("gravity"),
    min: 0,
    max: 128,
    maxCode: OOR,
    base: action({ type: "set_gravity", gravity: 16 }),
  },
  {
    name: "screen_shake.frames",
    field: aAt("frames"),
    min: 1,
    max: L.screenShakeFramesMax,
    maxCode: LIMIT_CODES.screenShakeFramesMax,
    base: action({ type: "screen_shake", frames: 10 }),
  },
  // goals
  {
    name: "survive.frames",
    field: ["winGoals", 0, "frames"],
    min: 1,
    max: L.timerFramesMax,
    maxCode: LIMIT_CODES.timerFramesMax,
    base: [[["winGoals"], [{ type: "survive", frames: 600 }]]],
  },
  {
    name: "win reach_counter.value",
    field: ["winGoals", 0, "value"],
    min: 1,
    max: L.scoreMax,
    maxCode: LIMIT_CODES.scoreMax,
    base: [[["winGoals"], [{ type: "reach_counter", counter: "score", value: 10 }]]],
  },
  {
    name: "lose reach_counter.value",
    field: ["loseGoals", 0, "value"],
    min: 1,
    max: L.scoreMax,
    maxCode: LIMIT_CODES.scoreMax,
    base: [[["loseGoals"], [{ type: "reach_counter", counter: "score", value: 10 }]]],
  },
  {
    name: "timer_out.frames",
    field: ["loseGoals", 0, "frames"],
    min: 1,
    max: L.timerFramesMax,
    maxCode: LIMIT_CODES.timerFramesMax,
    base: [[["loseGoals"], [{ type: "timer_out", frames: 600 }]]],
  },
  // spawners
  {
    name: "spawner.startFrames",
    field: ["levels", 0, "spawners", 0, "startFrames"],
    min: 0,
    max: L.timerFramesMax,
    maxCode: LIMIT_CODES.timerFramesMax,
  },
  {
    name: "spawner.everyFrames",
    field: ["levels", 0, "spawners", 0, "everyFrames"],
    min: 1,
    max: L.timerFramesMax,
    maxCode: LIMIT_CODES.timerFramesMax,
  },
  {
    name: "spawner.spreadX",
    field: ["levels", 0, "spawners", 0, "spreadX"],
    min: 0,
    max: L.levelWidthMax - 1,
  },
  {
    name: "spawner.maxAlive",
    field: ["levels", 0, "spawners", 0, "maxAlive"],
    min: 1,
    max: L.liveEntitiesMax,
    maxCode: LIMIT_CODES.liveEntitiesMax,
  },
];

describe("RecipeSchema: numeric limits and fixed-point ranges (2.x, 3.2, 3.4, 3.5)", () => {
  for (const row of NUMBERS) {
    describe(row.name, () => {
      const base = row.base ?? [];
      const put = (v: unknown) => mutated([...base, [row.field, v]]);
      it("accepts the minimum and the maximum", () => {
        expect(accepted(put(row.min)), `min ${row.min}`).toBe(true);
        expect(accepted(put(row.max)), `max ${row.max}`).toBe(true);
      });
      it("rejects one below the minimum and one above the maximum, at the field", () => {
        expect(rejectedAt(put(row.min - 1), row.field), `below ${row.min}`).toBe(true);
        expect(rejectedAt(put(row.max + 1), row.field), `above ${row.max}`).toBe(true);
      });
      it("names the limit or out_of_range one above the maximum", () => {
        if (row.maxCode !== undefined) {
          expect(rejectedWith(put(row.max + 1), row.field, row.maxCode)).toBe(true);
        }
      });
      it("rejects fractions, NaN, infinities, strings, and booleans without coercion", () => {
        const middle = Math.min(row.max, Math.max(row.min, 1));
        for (const v of [middle + 0.5, Number.NaN, Infinity, -Infinity, String(middle), true]) {
          expect(accepted(put(v)), String(v)).toBe(false);
        }
        if (row.min === 0) {
          expect(accepted(put(-0))).toBe(false);
        }
      });
    });
  }
  it("rejects schemaVersion and engineVersion below 1 or not whole", () => {
    for (const key of ["schemaVersion", "engineVersion"]) {
      expect(accepted(mutated([[[key], 1]]))).toBe(true);
      for (const v of [0, -1, 1.5, "1", Number.NaN]) {
        expect(accepted(mutated([[[key], v]])), `${key} ${String(v)}`).toBe(false);
      }
    }
  });
});

// ----- collection sizes -----
describe("RecipeSchema: collection sizes (3.2)", () => {
  interface ArrRow {
    readonly path: Path;
    readonly min: number;
    readonly max: number;
    readonly item: unknown;
  }
  const level = MINIMAL.levels[0];
  const rows: ArrRow[] = [
    { path: ["counters"], min: 1, max: L.countersMax, item: MINIMAL.counters[0] },
    { path: ["entityDefs"], min: 0, max: L.entityDefsMax, item: MINIMAL.entityDefs[0] },
    { path: ["rules"], min: 0, max: L.rulesMax, item: MINIMAL.rules[0] },
    { path: ["winGoals"], min: 0, max: L.goalsMax, item: MINIMAL.winGoals[0] },
    { path: ["loseGoals"], min: 0, max: L.goalsMax, item: MINIMAL.loseGoals[0] },
    { path: ["levels"], min: 1, max: L.levelsMax, item: level },
    { path: ["startingItems"], min: 0, max: L.inventorySlots, item: "star_coin" },
    { path: ["artSlots"], min: 0, max: L.artSlotsMax, item: MINIMAL.artSlots[0] },
    { path: ["audioSlots"], min: 0, max: L.audioSlotsMax, item: MINIMAL.audioSlots[0] },
    { path: ["artSlots", 0, "frames"], min: 1, max: L.artFramesMax, item: ["blob"] },
    {
      path: ["entityDefs", 0, "behaviors"],
      min: 0,
      max: L.behaviorsPerEntityMax,
      item: MINIMAL.entityDefs[0]?.behaviors[0],
    },
    {
      path: ["rules", 0, "actions"],
      min: 1,
      max: L.actionsPerRuleMax,
      item: MINIMAL.rules[0]?.actions[0],
    },
    { path: ["levels", 0, "areas"], min: 0, max: L.areasPerLevelMax, item: level?.areas[0] },
    {
      path: ["levels", 0, "placements"],
      min: 0,
      max: L.placementsPerLevelMax,
      item: level?.placements[0],
    },
    {
      path: ["levels", 0, "spawners"],
      min: 0,
      max: L.spawnersPerLevelMax,
      item: level?.spawners[0],
    },
  ];
  const filled = (row: ArrRow, n: number) =>
    mutated([[row.path, Array.from({ length: n }, () => row.item)]]);
  for (const row of rows) {
    it(`${label(row.path)}: accepts ${row.min} and ${row.max} entries, rejects ${row.max + 1}`, () => {
      expect(accepted(filled(row, row.min)), `${row.min} entries`).toBe(true);
      expect(accepted(filled(row, row.max)), `${row.max} entries`).toBe(true);
      expect(rejectedAt(filled(row, row.max + 1), row.path)).toBe(true);
      if (row.min > 0) {
        expect(rejectedAt(filled(row, row.min - 1), row.path)).toBe(true);
      }
    });
  }
  it("placementsPerLevelMax equals liveEntitiesMax (3.9)", () => {
    expect(L.placementsPerLevelMax).toBe(L.liveEntitiesMax);
  });
});

// ----- levels -----
describe("RecipeSchema: levels (2.9)", () => {
  const sized = (width: number, height: number) =>
    mutated([
      [["levels", 0, "width"], width],
      [["levels", 0, "height"], height],
      [["levels", 0, "rows"], Array.from({ length: height }, () => ".".repeat(width))],
    ]);
  it("accepts width 1 and levelWidthMax, rejects 0 and one above", () => {
    expect(accepted(sized(1, 4))).toBe(true);
    expect(accepted(sized(L.levelWidthMax, 4))).toBe(true);
    expect(rejectedAt(sized(0, 4), ["levels", 0, "width"])).toBe(true);
    expect(
      rejectedWith(
        sized(L.levelWidthMax + 1, 4),
        ["levels", 0, "width"],
        LIMIT_CODES.levelWidthMax,
      ),
    ).toBe(true);
  });
  it("accepts height 1 and levelHeightMax, rejects 0 and one above", () => {
    expect(accepted(sized(8, 1))).toBe(true);
    expect(accepted(sized(8, L.levelHeightMax))).toBe(true);
    expect(rejectedAt(sized(8, 0), ["levels", 0, "height"])).toBe(true);
    expect(
      rejectedWith(
        sized(8, L.levelHeightMax + 1),
        ["levels", 0, "height"],
        LIMIT_CODES.levelHeightMax,
      ),
    ).toBe(true);
  });
  it("rejects fractional and non-numeric width and height", () => {
    for (const key of ["width", "height"]) {
      for (const v of [2.5, Number.NaN, "4", true]) {
        expect(accepted(mutated([[["levels", 0, key], v]])), `${key} ${String(v)}`).toBe(false);
      }
    }
  });
  it("holds rows and legend as plain strings; map size is checked by the validator, not here", () => {
    expect(accepted(mutated([[["levels", 0, "rows"], [7]]]))).toBe(false);
    expect(accepted(mutated([[["levels", 0, "legend", 0, "ch"], ""]]))).toBe(false);
    expect(accepted(mutated([[["levels", 0, "legend", 0, "ch"], "ab"]]))).toBe(false);
  });
});

// ----- tagged unions -----
describe("RecipeSchema: behaviors, triggers, actions, conditions, goals (2.6, 2.7, 2.8, 2.17)", () => {
  const behaviors = [
    { type: "drift", vx: 16, vy: -16 },
    { type: "patrol", axis: "y", speed: 64, ledgeTurn: true },
    { type: "wander", speed: 64, everyFrames: 30 },
    { type: "seek", target: { match: "kind", kind: "enemy" }, speed: 64 },
    { type: "flee", target: { match: "def", def: "ghost_enemy" }, speed: 64 },
    { type: "bounce", vx: 64, vy: -64 },
    { type: "shoot", def: "bolt", everyFrames: 30, dir: "toward_player", speed: 512 },
    { type: "lifetime", frames: 60 },
  ];
  it("accepts every behavior type and the whole dir list of shoot", () => {
    for (const b of behaviors) {
      expect(accepted(mutated(behavior(b))), String(b.type)).toBe(true);
    }
    for (const dir of ["left", "right", "up", "down", "toward_player"]) {
      expect(
        accepted(mutated(behavior({ type: "shoot", def: "bolt", everyFrames: 3, dir, speed: 1 }))),
        dir,
      ).toBe(true);
    }
    expect(
      accepted(
        mutated(behavior({ type: "shoot", def: "bolt", everyFrames: 3, dir: "diag", speed: 1 })),
      ),
    ).toBe(false);
    expect(
      accepted(mutated(behavior({ type: "patrol", axis: "z", speed: 1, ledgeTurn: false }))),
    ).toBe(false);
  });
  it("rejects an unknown behavior type, a missing type, and parameters of another type", () => {
    expect(accepted(mutated(behavior({ type: "orbit", speed: 1 })))).toBe(false);
    expect(accepted(mutated(behavior({ vx: 1, vy: 1 })))).toBe(false);
    expect(accepted(mutated(behavior({ type: "drift", vx: 1, vy: 1, speed: 1 })))).toBe(false);
    expect(accepted(mutated(behavior({ type: "lifetime", vx: 1 })))).toBe(false);
  });

  const triggers = [
    { type: "game_start" },
    { type: "button_pressed", button: "a" },
    { type: "touch", a: { match: "kind", kind: "enemy" }, b: { match: "def", def: "star_coin" } },
    { type: "timer", frames: 60, repeat: false },
    { type: "health_zero", who: { match: "player" } },
    { type: "counter_reached", counter: "score", value: 5 },
    { type: "area_entered", area: "exit_zone" },
    { type: "all_collected", kind: "coin" },
    { type: "entity_destroyed", who: { match: "kind", kind: "enemy" } },
  ];
  it("accepts every trigger type", () => {
    for (const t of triggers) {
      expect(accepted(mutated([[["rules", 0, "trigger"], t]])), String(t.type)).toBe(true);
    }
  });
  it("accepts the 8 button names and rejects others", () => {
    for (const b of ["right", "left", "up", "down", "a", "b", "select"]) {
      expect(
        accepted(mutated([[["rules", 0, "trigger"], { type: "button_pressed", button: b }]])),
        b,
      ).toBe(true);
    }
    expect(
      accepted(mutated([[["rules", 0, "trigger"], { type: "button_pressed", button: "turbo" }]])),
    ).toBe(false);
  });
  it("rejects an unknown trigger type, an extra parameter, and a missing parameter", () => {
    const at = ["rules", 0, "trigger"] as const;
    expect(accepted(mutated([[at, { type: "battle_start" }]]))).toBe(false);
    expect(accepted(mutated([[at, { type: "game_start", frames: 1 }]]))).toBe(false);
    expect(accepted(mutated([[at, { type: "timer", frames: 60 }]]))).toBe(false);
    expect(accepted(mutated([[at, { type: "touch", a: { match: "player" } }]]))).toBe(false);
    expect(accepted(mutated([[at, { type: "all_collected", kind: "dragon" }]]))).toBe(false);
  });
  it("accepts the three match variants and rejects a mixed one", () => {
    const at = ["rules", 0, "trigger"] as const;
    const who = (m: unknown) => mutated([[at, { type: "health_zero", who: m }]]);
    expect(accepted(who({ match: "player" }))).toBe(true);
    expect(accepted(who({ match: "kind", kind: "ghost" }))).toBe(true);
    expect(accepted(who({ match: "def", def: "ghost_enemy" }))).toBe(true);
    expect(accepted(who({ match: "player", kind: "ghost" }))).toBe(false);
    expect(accepted(who({ match: "kind" }))).toBe(false);
    expect(accepted(who({ match: "fighter", seat: 0 }))).toBe(false);
    expect(accepted(who({ match: "event_entity" }))).toBe(false);
  });

  const actions = [
    { type: "add_counter", counter: "score", amount: -3 },
    { type: "set_counter", counter: "score", value: 0 },
    { type: "change_health", target: { ref: "event_entity" }, amount: 2 },
    { type: "spawn", def: "ghost_enemy", x: 2, y: 3, spreadX: 4 },
    { type: "destroy", target: { ref: "def", def: "ghost_enemy" } },
    { type: "set_velocity", target: { ref: "player" }, vx: -5, vy: 5 },
    { type: "teleport", target: { ref: "player" }, x: 1, y: 1 },
    { type: "play_sound", slot: "blip_slot" },
    { type: "show_text", text: "BOO!" },
    { type: "set_flag", flag: "door_open", value: true },
    { type: "change_level", level: "level_one" },
    { type: "set_gravity", gravity: 0 },
    { type: "toggle_ability", ability: "dash", on: false },
    { type: "screen_shake", frames: 5 },
    { type: "win" },
    { type: "lose" },
  ];
  it("accepts every action type", () => {
    for (const a of actions) {
      expect(accepted(mutated(action(a))), String(a.type)).toBe(true);
    }
  });
  it("rejects unknown actions, extra and missing parameters, and bad selectors", () => {
    expect(accepted(mutated(action({ type: "add_score", amount: 1 })))).toBe(false);
    expect(accepted(mutated(action({ type: "win", amount: 1 })))).toBe(false);
    expect(accepted(mutated(action({ type: "spawn", def: "ghost_enemy", x: 1, y: 1 })))).toBe(
      false,
    );
    expect(accepted(mutated(action({ type: "toggle_ability", ability: "fly", on: true })))).toBe(
      false,
    );
    expect(
      accepted(mutated(action({ type: "destroy", target: { ref: "fighter", seat: 1 } }))),
    ).toBe(false);
    expect(
      accepted(mutated(action({ type: "destroy", target: { ref: "kind", kind: "enemy" } }))),
    ).toBe(false);
    expect(accepted(mutated(action({ type: "destroy", target: { match: "player" } })))).toBe(false);
  });

  it("accepts a condition of null, flag_is, or has_item and rejects the rest", () => {
    const at = ["rules", 0, "condition"] as const;
    expect(accepted(mutated([[at, null]]))).toBe(true);
    expect(accepted(mutated([[at, { type: "flag_is", flag: "door_open", value: false }]]))).toBe(
      true,
    );
    expect(accepted(mutated([[at, { type: "has_item", item: "star_coin" }]]))).toBe(true);
    expect(accepted(mutated([[at, { type: "has_item" }]]))).toBe(false);
    expect(accepted(mutated([[at, { type: "flag_is", flag: "x" }]]))).toBe(false);
    expect(accepted(mutated([[at, { type: "always" }]]))).toBe(false);
    expect(accepted(mutated([[at, [{ type: "has_item", item: "star_coin" }]]]))).toBe(false);
  });

  it("accepts the win and lose goals of console-spec.md, each in its own list", () => {
    const win = [
      { type: "collect_all", kind: "coin" },
      { type: "reach_exit", area: "exit_zone" },
      { type: "survive", frames: 600 },
      { type: "reach_counter", counter: "score", value: 10 },
    ];
    const lose = [
      { type: "health_zero" },
      { type: "timer_out", frames: 600 },
      { type: "reach_counter", counter: "score", value: 10 },
    ];
    for (const g of win) {
      expect(accepted(mutated([[["winGoals"], [g]]])), `win ${g.type}`).toBe(true);
    }
    for (const g of lose) {
      expect(accepted(mutated([[["loseGoals"], [g]]])), `lose ${g.type}`).toBe(true);
    }
    expect(accepted(mutated([[["winGoals"], [{ type: "health_zero" }]]]))).toBe(false);
    expect(accepted(mutated([[["winGoals"], [{ type: "timer_out", frames: 5 }]]]))).toBe(false);
    expect(accepted(mutated([[["loseGoals"], [{ type: "collect_all", kind: "coin" }]]]))).toBe(
      false,
    );
    expect(accepted(mutated([[["loseGoals"], [{ type: "survive", frames: 5 }]]]))).toBe(false);
    expect(accepted(mutated([[["winGoals"], [{ type: "survive", seconds: 10 }]]]))).toBe(false);
    expect(accepted(mutated([[["winGoals"], [{ type: "collect_all" }]]]))).toBe(false);
    expect(accepted(mutated([[["winGoals"], [{ type: "health_zero", frames: 1 }]]]))).toBe(false);
  });
});

// ----- assets and console formats -----
describe("RecipeSchema: assets (2.10, 2.18)", () => {
  const tileAt = ["assets", 0, "rows"] as const;
  it("accepts tile rows of 8 strings of 8 shade digits 0 to 3", () => {
    expect(accepted(mutated([[tileAt, tileRows("0")]]))).toBe(true);
    expect(accepted(mutated([[tileAt, tileRows("3")]]))).toBe(true);
    expect(accepted(mutated([[tileAt, ["01230123", ...tileRows("1").slice(1)]]]))).toBe(true);
  });
  it("rejects a tile with a bad digit, a bad row length, or a bad row count", () => {
    const bad = (rows: unknown) => rejectedAt(mutated([[tileAt, rows]]), tileAt);
    expect(bad(["00000004", ...tileRows("1").slice(1)])).toBe(true);
    expect(bad(["0000000a", ...tileRows("1").slice(1)])).toBe(true);
    expect(bad(["0000000", ...tileRows("1").slice(1)])).toBe(true);
    expect(bad(["000000000", ...tileRows("1").slice(1)])).toBe(true);
    expect(bad(tileRows("1").slice(1))).toBe(true);
    expect(bad([...tileRows("1"), "11111111"])).toBe(true);
    expect(bad([...tileRows("1").slice(1), 11111111])).toBe(true);
  });
  it("rejects an unknown asset kind and a typed array", () => {
    expect(accepted(mutated([[["assets", 0, "kind"], "image"]]))).toBe(false);
    expect(accepted(mutated([[["assets", 0, "rows"], new Uint8Array(16)]]))).toBe(false);
    expect(
      accepted(mutated([[["assets", 0], { id: "floor", kind: "tile", rows: [], bytes: [] }]])),
    ).toBe(false);
  });

  // Range rows shared by the sfx instrument and each music track instrument.
  const instrumentAt = (base: Path): Path => [...base, "instrument"];
  const bases: { name: string; base: Path }[] = [
    { name: "sfx", base: SFX_AT },
    { name: "music track", base: [...MUSIC_AT, "tracks", 2] },
  ];
  for (const { name, base } of bases) {
    const inst = instrumentAt(base);
    const rng = (key: string | readonly string[], min: number, max: number) => {
      const path: Path = [...inst, ...(typeof key === "string" ? [key] : key)];
      return { path, min, max };
    };
    it(`${name} instrument: numeric fields accept their bounds and reject one outside`, () => {
      for (const r of [
        rng("volume", 0, LIMITS.volumeMax),
        rng("duty", 0, 3),
        rng("noiseMode", 0, 1),
        rng(["envelope", "period"], 1, LIMITS.envelopePeriodMax),
        rng(["sweep", "delta"], -LIMITS.sweepDeltaMax, LIMITS.sweepDeltaMax),
        rng(["sweep", "period"], 1, LIMITS.sweepPeriodMax),
      ]) {
        expect(accepted(mutated([[r.path, r.min]])), `${label(r.path)} min`).toBe(true);
        expect(accepted(mutated([[r.path, r.max]])), `${label(r.path)} max`).toBe(true);
        expect(rejectedAt(mutated([[r.path, r.max + 1]]), r.path), `${label(r.path)} above`).toBe(
          true,
        );
        expect(rejectedAt(mutated([[r.path, 0.5]]), r.path), `${label(r.path)} fraction`).toBe(
          true,
        );
      }
      for (const path of [
        [...inst, "volume"],
        [...inst, "duty"],
        [...inst, "noiseMode"],
        [...inst, "envelope", "period"],
        [...inst, "sweep", "period"],
      ] as Path[]) {
        expect(rejectedAt(mutated([[path, -1]]), path), `${label(path)} below 0`).toBe(true);
      }
      expect(
        rejectedAt(mutated([[[...inst, "sweep", "delta"], -LIMITS.sweepDeltaMax - 1]]), [
          ...inst,
          "sweep",
          "delta",
        ]),
      ).toBe(true);
    });
    it(`${name} instrument: envelope.dir is -1, 0, or 1`, () => {
      const p: Path = [...inst, "envelope", "dir"];
      for (const v of [-1, 0, 1]) {
        expect(accepted(mutated([[p, v]])), String(v)).toBe(true);
      }
      for (const v of [-2, 2, 0.5]) {
        expect(rejectedAt(mutated([[p, v]]), p), String(v)).toBe(true);
      }
    });
    it(`${name} instrument: wave holds exactly ${LIMITS.waveSamples} samples from 0 to ${LIMITS.waveLevels - 1}`, () => {
      const p: Path = [...inst, "wave"];
      const wave = (n: number, v = 0) => Array.from({ length: n }, () => v);
      expect(accepted(mutated([[p, wave(32, 0)]]))).toBe(true);
      expect(accepted(mutated([[p, wave(32, 15)]]))).toBe(true);
      expect(rejectedAt(mutated([[p, wave(31)]]), p)).toBe(true);
      expect(rejectedAt(mutated([[p, wave(33)]]), p)).toBe(true);
      expect(rejectedAt(mutated([[p, wave(32, 16)]]), p)).toBe(true);
      expect(rejectedAt(mutated([[p, wave(32, -1)]]), p)).toBe(true);
      expect(rejectedAt(mutated([[p, wave(32, 0.5)]]), p)).toBe(true);
    });
  }

  it("sfx: channel is 0 to 3", () => {
    const p: Path = [...SFX_AT, "channel"];
    for (const v of [0, 1, 2, 3]) {
      expect(accepted(mutated([[p, v]])), String(v)).toBe(true);
    }
    for (const v of [-1, 4]) {
      expect(rejectedAt(mutated([[p, v]]), p), String(v)).toBe(true);
    }
  });
  it("sfx: steps hold 1 to sfxStepsMax entries", () => {
    const p: Path = [...SFX_AT, "steps"];
    const steps = (n: number) => Array.from({ length: n }, () => ({ pitch: 100, frames: 1 }));
    expect(accepted(mutated([[p, steps(1)]]))).toBe(true);
    expect(accepted(mutated([[p, steps(LIMITS.sfxStepsMax)]]))).toBe(true);
    expect(rejectedAt(mutated([[p, steps(0)]]), p)).toBe(true);
    expect(rejectedAt(mutated([[p, steps(LIMITS.sfxStepsMax + 1)]]), p)).toBe(true);
  });
  it("sfx: a step pitch is CELL_REST (-2) or 0 to pitchMax, frames 1 to sfxStepFramesMax", () => {
    const pitch: Path = [...SFX_AT, "steps", 0, "pitch"];
    const frames: Path = [...SFX_AT, "steps", 0, "frames"];
    for (const v of [-2, 0, 1, LIMITS.pitchMax]) {
      expect(accepted(mutated([[pitch, v]])), `pitch ${v}`).toBe(true);
    }
    for (const v of [-3, -1, LIMITS.pitchMax + 1, 0.5]) {
      expect(rejectedAt(mutated([[pitch, v]]), pitch), `pitch ${v}`).toBe(true);
    }
    for (const v of [1, LIMITS.sfxStepFramesMax]) {
      expect(accepted(mutated([[frames, v]])), `frames ${v}`).toBe(true);
    }
    for (const v of [0, LIMITS.sfxStepFramesMax + 1, 0.5]) {
      expect(rejectedAt(mutated([[frames, v]]), frames), `frames ${v}`).toBe(true);
    }
  });

  // Cells are resized with `rows`, so these tests do not depend on where the length is checked.
  const patternWith = (rows: number, rowFrames: number) =>
    mutated([
      [[...MUSIC_AT, "rows"], rows],
      [[...MUSIC_AT, "rowFrames"], rowFrames],
      ...[0, 1, 2, 3].map(
        (t): Edit => [[...MUSIC_AT, "tracks", t, "cells"], Array.from({ length: rows }, () => 60)],
      ),
    ]);
  it("music: rows are 1 to musicRowsMax and rowFrames 1 to rowFramesMax", () => {
    expect(accepted(patternWith(1, 1))).toBe(true);
    expect(accepted(patternWith(LIMITS.musicRowsMax, LIMITS.rowFramesMax))).toBe(true);
    expect(rejectedAt(patternWith(0, 10), [...MUSIC_AT, "rows"])).toBe(true);
    expect(rejectedAt(patternWith(LIMITS.musicRowsMax + 1, 10), [...MUSIC_AT, "rows"])).toBe(true);
    expect(rejectedAt(patternWith(4, 0), [...MUSIC_AT, "rowFrames"])).toBe(true);
    expect(rejectedAt(patternWith(4, LIMITS.rowFramesMax + 1), [...MUSIC_AT, "rowFrames"])).toBe(
      true,
    );
  });
  it("music: tracks are exactly 4", () => {
    const p: Path = [...MUSIC_AT, "tracks"];
    const tracks = (n: number) => Array.from({ length: n }, () => musicTrack());
    expect(accepted(mutated([[p, tracks(4)]]))).toBe(true);
    for (const n of [0, 3, 5]) {
      expect(rejectedAt(mutated([[p, tracks(n)]]), p), `${n} tracks`).toBe(true);
    }
  });
  it("music: a cell is a pitch 0 to pitchMax, CELL_HOLD (-1), or CELL_REST (-2)", () => {
    const p: Path = [...MUSIC_AT, "tracks", 0, "cells", 1];
    for (const v of [-2, -1, 0, LIMITS.pitchMax]) {
      expect(accepted(mutated([[p, v]])), String(v)).toBe(true);
    }
    for (const v of [-3, LIMITS.pitchMax + 1, 0.5, "60"]) {
      expect(rejectedAt(mutated([[p, v]]), p), String(v)).toBe(true);
    }
  });
});

// ----- art and audio slots, skin -----
describe("RecipeSchema: art slots, audio slots, skin (2.11 to 2.13)", () => {
  it("holds art slot frames as arrays of ids", () => {
    expect(
      accepted(
        mutated([
          [
            ["artSlots", 0, "frames"],
            [["blob"], ["blob"]],
          ],
        ]),
      ),
    ).toBe(true);
    expect(accepted(mutated([[["artSlots", 0, "frames"], [["a", "b", "c", "d"]]]]))).toBe(true);
    expect(accepted(mutated([[["artSlots", 0, "frames"], ["blob"]]]))).toBe(false);
    expect(accepted(mutated([[["artSlots", 0, "frames"], [[5]]]]))).toBe(false);
  });
  it("requires both asset and preset keys on an audio slot, each an id or null", () => {
    const p = ["audioSlots", 0] as const;
    expect(accepted(mutated([[p, { id: "s", asset: null, preset: "jump" }]]))).toBe(true);
    expect(accepted(mutated([[p, { id: "s", asset: "blip", preset: null }]]))).toBe(true);
    expect(accepted(mutated([[p, { id: "s", asset: "blip" }]]))).toBe(false);
    expect(accepted(mutated([[p, { id: "s", preset: "jump" }]]))).toBe(false);
    expect(accepted(mutated([[p, { id: "s", asset: 3, preset: null }]]))).toBe(false);
    expect(accepted(mutated([[p, { id: "s", asset: null, preset: 3 }]]))).toBe(false);
  });
  it("requires palette and labelStyle in the skin, and fills in neither", () => {
    expect(accepted(mutated([[["skin"], { labelStyle: "plain_cart" }]]))).toBe(false);
    expect(accepted(mutated([[["skin"], { palette: PALETTE_IDS[0] }]]))).toBe(false);
    expect(accepted(mutated([[["skin"], {}]]))).toBe(false);
  });
});
