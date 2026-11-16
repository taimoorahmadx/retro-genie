// Pins the edit op parser `parseOps` (design "Edit operations"): one accepted example for each of
// the five op types, one rejecting example for each rule of R5.7, the list-level checks that run
// before any op is read, the JSON round trip of R5.10, and the rule that errors never copy free
// text from the input (R5.9).
//
// Shapes (design "Edit operations"):
//   { type: "set", path, value } | { type: "add", path, entry } | { type: "remove", path, id }
//   | { type: "switch_template", templateId } | { type: "compose", recipe }
// Result: `{ ok: true, value: ops }` or `{ ok: false, error: EditError[] }` (the `ok`/`err` helpers).
// Entries of `startingItems` are plain ids, so `add` carries the id string as the entry and
// `remove` names it by `id`.
//
// Error codes. Where the design table maps a rule to one code, the test pins it. Where two codes
// are both defensible for one rule (the design does not say whether a non-object op is
// `wrong_type` or `op_bad_type`, for example), the test accepts either and says so with `oneOf`.
// Every test still pins the op position (`op`), or its absence for list-level errors.
// Spec: game-schema-and-template-system, task 4.1. Requirements 5.1 to 5.10.
import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "./errors";
import { LIMIT_CODES, SCHEMA_LIMITS } from "./limits";
import { parseOps } from "./ops";
import { deepFreeze, PALETTE_IDS } from "./vocabulary";

type Json = Record<string, unknown>;

// ----- fixtures -----

const tileRows = (shade: string): string[] => Array.from({ length: 8 }, () => shade.repeat(8));
const instrument = () => ({
  volume: 8,
  envelope: { dir: 0, period: 0 },
  duty: 0,
  wave: Array.from({ length: 32 }, () => 0),
  noiseMode: 0,
  sweep: { delta: 0, period: 0 },
});
const musicTrack = () => ({ instrument: instrument(), cells: [60, -1, -2, 60] });

const entityDef = (id = "extra_def"): Json => ({
  id,
  kind: "enemy",
  role: "neutral",
  size: 8,
  artSlot: "blob_art",
  gravity: false,
  health: 1,
  damage: 0,
  reward: null,
  behaviors: [],
});
const rule = (id = "extra_rule"): Json => ({
  id,
  trigger: { type: "game_start" },
  condition: null,
  actions: [{ type: "screen_shake", frames: 5 }],
});
const counter = (id = "extra_counter"): Json => ({ id, label: "LIVES", start: 0, max: 9 });
const tileAsset = (id = "extra_tile"): Json => ({ id, kind: "tile", rows: tileRows("1") });
const sfxAsset = (id = "extra_sfx"): Json => ({
  id,
  kind: "sfx",
  channel: 0,
  instrument: instrument(),
  steps: [{ pitch: 440, frames: 4 }],
});
const musicAsset = (id = "extra_music"): Json => ({
  id,
  kind: "music",
  rowFrames: 10,
  rows: 4,
  tracks: [musicTrack(), musicTrack(), musicTrack(), musicTrack()],
});
const artSlot = (id = "extra_art"): Json => ({ id, frames: [["blob"]] });
const audioSlot = (id = "extra_slot"): Json => ({ id, asset: "blip", preset: null });
const area = (id = "extra_area"): Json => ({ id, x: 1, y: 1, w: 2, h: 2 });
const placement = (id = "extra_place"): Json => ({ id, def: "star_coin", x: 2, y: 1 });
const spawner = (id = "extra_spawn"): Json => ({
  id,
  def: "ghost_enemy",
  startFrames: 0,
  everyFrames: 60,
  x: 6,
  y: 0,
  spreadX: 0,
  maxAlive: 2,
});

const set = (path: unknown, value: unknown): Json => ({ type: "set", path, value });
const add = (path: unknown, entry: unknown): Json => ({ type: "add", path, entry });
const remove = (path: unknown, id: unknown): Json => ({ type: "remove", path, id });
const sw = (templateId: unknown = "ghost-runner"): Json => ({
  type: "switch_template",
  templateId,
});
const compose = (recipe: unknown = { title: "ANY" }): Json => ({ type: "compose", recipe });

// A list with every op type in a valid order (the start op first).
const MIXED_VALID: Json[] = [
  sw("haunted-maze"),
  set(["title"], "NEW TITLE"),
  add(["entityDefs"], entityDef()),
  remove(["rules"], "grab_coin"),
];

const run = (input: unknown) => parseOps(input);

function errorsOf(input: unknown) {
  const result = run(input);
  if (result.ok) throw new Error(`expected a rejection, got ok for ${JSON.stringify(input)}`);
  return result.error;
}

// The rejection must name this op and carry one of the allowed codes. `oneOf` is more than one
// code only where the design leaves the code open (see the header).
function expectRejected(input: unknown, oneOf: readonly string[], op: number | undefined) {
  const result = run(input);
  expect(result.ok).toBe(false);
  if (result.ok) return;
  expect(result.error.length).toBeGreaterThan(0);
  const first = result.error[0];
  expect(oneOf).toContain(first?.code);
  for (const entry of result.error) {
    expect(ERROR_CODES).toContain(entry.code);
    expect(Array.isArray(entry.path)).toBe(true);
    if (op === undefined) expect("op" in entry).toBe(false);
    else expect(entry.op).toBe(op);
  }
  // A rejected list returns no ops at all (R5.7).
  expect("value" in result).toBe(false);
}

const reject = (op: Json, oneOf: readonly string[]) => expectRejected([op], oneOf, 0);

// ----- each op type accepts a valid example (R5.1 to R5.5) -----

describe("parseOps accepts each op type", () => {
  const accepted: [string, Json][] = [
    ["set a top-level field", set(["title"], "NEW TITLE")],
    ["set a nested field", set(["world", "gravity"], 40)],
    ["set a player field", set(["player", "health"], 5)],
    ["set a field of an entry selected by id", set(["entityDefs", "ghost_enemy", "damage"], 2)],
    ["set a counter label by id", set(["counters", "score", "label"], "PTS")],
    ["set a skin palette", set(["skin", "palette"], PALETTE_IDS[0])],
    [
      "set a whole array without ids (behaviors)",
      set(["entityDefs", "ghost_enemy", "behaviors"], []),
    ],
    [
      "set one behavior by index",
      set(["entityDefs", "ghost_enemy", "behaviors", 0], {
        type: "patrol",
        axis: "x",
        speed: 64,
        ledgeTurn: true,
      }),
    ],
    ["set one rule action by index", set(["rules", "grab_coin", "actions", 0], { type: "win" })],
    [
      "set a rule trigger",
      set(["rules", "grab_coin", "trigger"], { type: "timer", frames: 30, repeat: true }),
    ],
    ["set a level's whole rows array", set(["levels", "level_one", "rows"], ["........"])],
    ["set one level row by index", set(["levels", "level_one", "rows", 2], "........")],
    [
      "set a field of a placement in a level",
      set(["levels", "level_one", "placements", "coin_one", "x"], 4),
    ],
    ["add an entity definition", add(["entityDefs"], entityDef())],
    ["add a rule", add(["rules"], rule())],
    ["add a counter", add(["counters"], counter())],
    ["add a tile asset", add(["assets"], tileAsset())],
    ["add an sfx asset", add(["assets"], sfxAsset())],
    ["add a music asset", add(["assets"], musicAsset())],
    ["add an art slot", add(["artSlots"], artSlot())],
    ["add an audio slot", add(["audioSlots"], audioSlot())],
    ["add a starting item (the entry is its id)", add(["startingItems"], "key_item")],
    [
      "add a placement to a level selected by id",
      add(["levels", "level_one", "placements"], placement()),
    ],
    ["add an area to a level", add(["levels", "level_one", "areas"], area())],
    ["add a spawner to a level", add(["levels", "level_one", "spawners"], spawner())],
    ["remove an entity definition", remove(["entityDefs"], "ghost_enemy")],
    ["remove a rule", remove(["rules"], "grab_coin")],
    ["remove a counter", remove(["counters"], "score")],
    ["remove an asset", remove(["assets"], "blip")],
    ["remove an art slot", remove(["artSlots"], "blob_art")],
    ["remove an audio slot", remove(["audioSlots"], "blip_slot")],
    ["remove a starting item", remove(["startingItems"], "key_item")],
    ["remove a placement from a level", remove(["levels", "level_one", "placements"], "coin_one")],
    ["remove an area from a level", remove(["levels", "level_one", "areas"], "exit_zone")],
    ["remove a spawner from a level", remove(["levels", "level_one", "spawners"], "spawn_one")],
    ["switch_template", sw("ghost-runner")],
    ["switch_template with one-character id", sw("a")],
    ["compose with a recipe-shaped object", compose({ schemaVersion: 1, title: "COMPOSED" })],
  ];

  for (const [name, op] of accepted) {
    it(name, () => {
      const result = run([op]);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.value).toStrictEqual([op]);
    });
  }

  it("accepts a list with every op type (a start op first)", () => {
    const result = run(MIXED_VALID);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toStrictEqual(MIXED_VALID);
  });

  it("accepts a compose value that is any plain object, even an empty one (R5.4)", () => {
    expect(run([compose({})]).ok).toBe(true);
    expect(run([compose({ title: 12 })]).ok).toBe(true);
  });

  it("accepts a start op followed by ordinary ops", () => {
    expect(run([compose(), set(["title"], "AFTER"), add(["rules"], rule())]).ok).toBe(true);
  });

  it("accepts the last index the schema allows for behaviors and rule actions", () => {
    const lastBehavior = SCHEMA_LIMITS.behaviorsPerEntityMax - 1;
    const lastAction = SCHEMA_LIMITS.actionsPerRuleMax - 1;
    expect(
      run([
        set(["entityDefs", "ghost_enemy", "behaviors", lastBehavior], {
          type: "lifetime",
          frames: 9,
        }),
      ]).ok,
    ).toBe(true);
    expect(run([set(["rules", "grab_coin", "actions", lastAction], { type: "win" })]).ok).toBe(
      true,
    );
  });
});

// ----- the parser leaves existence checks to applyOps (R5.8) -----

describe("parseOps checks only the op and the schema (R5.8)", () => {
  it("accepts ids in paths that name nothing", () => {
    expect(run([set(["entityDefs", "no_such_def", "damage"], 1)]).ok).toBe(true);
    expect(run([set(["levels", "no_such_level", "rows", 0], "........")]).ok).toBe(true);
    expect(run([remove(["rules"], "no_such_rule")]).ok).toBe(true);
  });

  it("accepts an add whose id may already exist", () => {
    expect(run([add(["entityDefs"], entityDef("ghost_enemy"))]).ok).toBe(true);
  });

  it("accepts a template id that is not in any catalog", () => {
    expect(run([sw("not-in-the-catalog")]).ok).toBe(true);
  });

  it("accepts an index that may lie beyond the collection, while within the schema's maximum", () => {
    expect(run([set(["levels", "level_one", "rows", 60], "........")]).ok).toBe(true);
  });
});

// ----- the empty list and list-level rules -----

describe("parseOps list-level rules (R5.7, R5.10)", () => {
  it("parses the empty array to an empty list", () => {
    const result = run([]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toStrictEqual([]);
  });

  it("accepts exactly opsPerEditMax ops", () => {
    const ops = Array.from({ length: SCHEMA_LIMITS.opsPerEditMax }, () => set(["title"], "SAME"));
    const result = run(ops);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toHaveLength(SCHEMA_LIMITS.opsPerEditMax);
  });

  it("rejects opsPerEditMax + 1 ops with the limit code and no op position", () => {
    const ops = Array.from({ length: SCHEMA_LIMITS.opsPerEditMax + 1 }, () =>
      set(["title"], "SAME"),
    );
    expectRejected(ops, [LIMIT_CODES.opsPerEditMax], undefined);
    expect(errorsOf(ops)[0]?.path).toEqual([]);
  });

  it("reports the length limit even when the ops are all malformed", () => {
    const ops = Array.from({ length: SCHEMA_LIMITS.opsPerEditMax + 1 }, () => 7);
    expectRejected(ops, [LIMIT_CODES.opsPerEditMax], undefined);
  });

  it("rejects a 65-op list without reading any op (Proxy fails on every element read)", () => {
    const reads: string[] = [];
    const target = Array.from({ length: SCHEMA_LIMITS.opsPerEditMax + 1 }, () =>
      set(["title"], "X"),
    );
    const note = (key: string | symbol) => {
      if (key !== "length") reads.push(String(key));
    };
    const spy = new Proxy(target, {
      get(t, key, receiver) {
        note(key);
        return key === "length" ? t.length : Reflect.get(t, key, receiver);
      },
      has(t, key) {
        note(key);
        return Reflect.has(t, key);
      },
      getOwnPropertyDescriptor(t, key) {
        note(key);
        return Reflect.getOwnPropertyDescriptor(t, key);
      },
      ownKeys(t) {
        reads.push("ownKeys");
        return Reflect.ownKeys(t);
      },
    });
    let result: ReturnType<typeof parseOps> | undefined;
    expect(() => {
      result = run(spy);
    }).not.toThrow();
    expect(result?.ok).toBe(false);
    if (result && !result.ok) {
      expect(result.error[0]?.code).toBe(LIMIT_CODES.opsPerEditMax);
      expect("op" in (result.error[0] ?? {})).toBe(false);
    }
    expect(reads).toEqual([]);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a number", 7],
    ["a string", "set"],
    ["a boolean", true],
    ["a plain object", { type: "set" }],
    ["an array-like object", { length: 0 }],
  ])("rejects %s as ops_not_array", (_name, value) => {
    expectRejected(value, ["ops_not_array"], undefined);
    expect(errorsOf(value)[0]?.path).toEqual([]);
  });

  it("rejects a start op anywhere but first", () => {
    expectRejected([set(["title"], "A"), sw()], ["op_start_not_first"], 1);
    expectRejected([set(["title"], "A"), compose()], ["op_start_not_first"], 1);
    expectRejected(
      [set(["title"], "A"), set(["title"], "B"), compose()],
      ["op_start_not_first"],
      2,
    );
  });

  it("rejects a second start op", () => {
    expectRejected([compose(), sw()], ["op_start_repeated"], 1);
    expectRejected([sw(), sw("other-id")], ["op_start_repeated"], 1);
    expectRejected([compose(), compose()], ["op_start_repeated"], 1);
  });

  it("rejects the whole list when one op is bad (no partial result)", () => {
    const list = [set(["title"], "OK"), set(["player", "health"], "bad"), set(["title"], "OK")];
    expectRejected(list, ["op_bad_value"], 1);
  });

  it("puts every error on the op that is bad", () => {
    const list = [set(["title"], "OK"), add(["rules"], rule()), set(["schemaVersion"], 2)];
    expectRejected(list, ["op_not_settable"], 2);
  });
});

// ----- malformed ops (R5.7) -----

describe("parseOps rejects a malformed op", () => {
  describe("not a plain object", () => {
    it.each([
      ["null", null],
      ["a number", 3],
      ["a string", "set"],
      ["a boolean", false],
      ["an array", []],
      ["an array holding an op", [set(["title"], "A")]],
      ["a Date", new Date(0)],
      ["a Map", new Map()],
    ])("%s", (_name, value) => {
      expectRejected([value], ["wrong_type", "op_bad_type"], 0);
    });

    it("a hole in a sparse array", () => {
      // biome-ignore lint/suspicious/noSparseArray: the hole is the point of this test
      const sparse = [set(["title"], "A"), , set(["title"], "B")];
      const result = run(sparse);
      expect(result.ok).toBe(false);
    });
  });

  describe("unknown or missing type", () => {
    it("an unknown type", () => {
      reject({ type: "explode", path: ["title"] }, ["op_bad_type"]);
    });
    it("a type that is not a string", () => {
      reject({ type: 5, path: ["title"], value: 1 }, ["op_bad_type", "wrong_type"]);
    });
    it("a type with the wrong case", () => {
      reject({ type: "SET", path: ["title"], value: "A" }, ["op_bad_type"]);
    });
    it("no type key", () => {
      reject({ path: ["title"], value: "A" }, ["op_bad_type", "missing_key"]);
    });
    it("a type of an inherited object property name", () => {
      reject({ type: "toString" }, ["op_bad_type"]);
    });
  });

  describe("missing or extra key", () => {
    it("set without a value", () => {
      reject({ type: "set", path: ["title"] }, ["missing_key"]);
    });
    it("set without a path", () => {
      reject({ type: "set", value: "A" }, ["missing_key"]);
    });
    it("add without an entry", () => {
      reject({ type: "add", path: ["rules"] }, ["missing_key"]);
    });
    it("remove without an id", () => {
      reject({ type: "remove", path: ["rules"] }, ["missing_key"]);
    });
    it("switch_template without a templateId", () => {
      reject({ type: "switch_template" }, ["missing_key"]);
    });
    it("compose without a recipe", () => {
      reject({ type: "compose" }, ["missing_key"]);
    });
    it("set with an extra key", () => {
      reject({ ...set(["title"], "A"), extra: 1 }, ["unknown_key"]);
    });
    it("set carrying the key of another op type", () => {
      reject({ ...set(["title"], "A"), entry: 1 }, ["unknown_key"]);
    });
    it("remove with an entry key as well as an id", () => {
      reject({ ...remove(["rules"], "grab_coin"), entry: rule() }, ["unknown_key"]);
    });
    it("switch_template with a path", () => {
      reject({ ...sw(), path: ["title"] }, ["unknown_key"]);
    });
    it("compose with an extra key", () => {
      reject({ ...compose(), extra: true }, ["unknown_key"]);
    });
    it("an own __proto__ key", () => {
      const hostile = JSON.parse('{"type":"win","__proto__":{"type":"set"}}') as unknown;
      expectRejected([hostile], ["unknown_key", "op_bad_type"], 0);
      const withProto = JSON.parse(
        '{"type":"set","path":["title"],"value":"A","__proto__":{"x":1}}',
      ) as unknown;
      expectRejected([withProto], ["unknown_key"], 0);
    });
  });

  describe("bad path (op_bad_path)", () => {
    it.each([
      ["a path that is not an array", "title"],
      ["a path that is null", null],
      ["a path that is an object", { 0: "title" }],
      ["a segment that is an object", [{}]],
      ["a segment that is a boolean", ["player", true]],
      ["a segment that is null", ["player", null]],
      ["an empty-string segment", ["player", ""]],
      ["a field name that does not exist at the top level", ["nonsense"]],
      ["a field name that does not exist in an object", ["player", "nonsense"]],
      ["a field name with the wrong case", ["Title"]],
    ])("set with %s", (_name, path) => {
      reject(set(path, 1), ["op_bad_path"]);
    });

    it("a fractional index", () => {
      reject(set(["rules", "grab_coin", "actions", 1.5], { type: "win" }), [
        "op_bad_path",
        "op_bad_index",
      ]);
    });

    it("an id segment that breaks the id rule (uppercase, space, too long)", () => {
      for (const bad of [
        "Bad Id",
        "UPPER",
        "1st",
        "a__b",
        "x".repeat(SCHEMA_LIMITS.idLengthMax + 1),
      ]) {
        reject(set(["entityDefs", bad, "damage"], 1), ["op_bad_path"]);
      }
    });

    it("an index where an id is expected", () => {
      reject(set(["entityDefs", 0, "damage"], 1), ["op_bad_path"]);
      reject(set(["levels", 0, "rows"], []), ["op_bad_path"]);
    });

    it("an id where an index is expected", () => {
      reject(
        set(["entityDefs", "ghost_enemy", "behaviors", "first"], { type: "lifetime", frames: 1 }),
        ["op_bad_path"],
      );
      reject(set(["levels", "level_one", "rows", "top"], "........"), ["op_bad_path"]);
    });

    it("an empty path", () => {
      reject(set([], 1), ["op_bad_path", "op_not_settable"]);
      reject(add([], rule()), ["op_bad_path", "op_not_addable"]);
      reject(remove([], "grab_coin"), ["op_bad_path", "op_not_addable"]);
    });

    it("an unknown collection for add and remove", () => {
      reject(add(["nonsense"], rule()), ["op_bad_path"]);
      reject(remove(["nonsense"], "grab_coin"), ["op_bad_path"]);
    });

    it("a path that goes below a scalar field", () => {
      reject(set(["title", "deeper"], "A"), ["op_bad_path"]);
    });
  });

  describe("path not settable (op_not_settable)", () => {
    it.each([
      ["schemaVersion", ["schemaVersion"]],
      ["the id of an entity definition", ["entityDefs", "ghost_enemy", "id"]],
      ["the id of a counter", ["counters", "score", "id"]],
      ["the id of a rule", ["rules", "grab_coin", "id"]],
      ["the id of a level", ["levels", "level_one", "id"]],
      ["the id of a placement", ["levels", "level_one", "placements", "coin_one", "id"]],
    ])("set on %s", (_name, path) => {
      reject(set(path, "other_id"), ["op_not_settable"]);
    });
  });

  describe("path not addable (op_not_addable)", () => {
    it.each([
      ["a scalar field", ["title"]],
      ["an object field", ["world"]],
      ["levels (not an addable collection)", ["levels"]],
      ["the player's abilities", ["player", "abilities"]],
      ["behaviors (entries have no id)", ["entityDefs", "ghost_enemy", "behaviors"]],
      ["rule actions (entries have no id)", ["rules", "grab_coin", "actions"]],
      ["level rows", ["levels", "level_one", "rows"]],
      ["the win goals", ["winGoals"]],
    ])("add to %s", (_name, path) => {
      reject(add(path, rule()), ["op_not_addable"]);
    });

    it("remove from a collection that is not addable", () => {
      reject(remove(["levels"], "level_one"), ["op_not_addable"]);
      reject(remove(["title"], "level_one"), ["op_not_addable"]);
      reject(remove(["entityDefs", "ghost_enemy", "behaviors"], "first"), ["op_not_addable"]);
    });
  });

  describe("index out of range (op_bad_index)", () => {
    it("a negative index", () => {
      reject(set(["entityDefs", "ghost_enemy", "behaviors", -1], { type: "lifetime", frames: 1 }), [
        "op_bad_index",
      ]);
      reject(set(["levels", "level_one", "rows", -1], "........"), ["op_bad_index"]);
    });

    it("an index at or above the schema's maximum for the array", () => {
      reject(
        set(["entityDefs", "ghost_enemy", "behaviors", SCHEMA_LIMITS.behaviorsPerEntityMax], {
          type: "lifetime",
          frames: 1,
        }),
        ["op_bad_index"],
      );
      reject(
        set(["rules", "grab_coin", "actions", SCHEMA_LIMITS.actionsPerRuleMax], { type: "win" }),
        ["op_bad_index"],
      );
      reject(set(["levels", "level_one", "rows", SCHEMA_LIMITS.levelHeightMax], "........"), [
        "op_bad_index",
      ]);
    });

    it("a very large index", () => {
      reject(set(["levels", "level_one", "rows", 1_000_000_000], "........"), ["op_bad_index"]);
    });
  });

  describe("value does not match the schema at the path (op_bad_value)", () => {
    it.each([
      ["a string for a number", ["player", "health"], "three"],
      ["a number over its limit", ["player", "health"], SCHEMA_LIMITS.healthMax + 1],
      ["a fraction for an integer", ["player", "health"], 1.5],
      ["NaN", ["player", "health"], Number.NaN],
      ["an infinity", ["player", "health"], Number.POSITIVE_INFINITY],
      ["a number below its range", ["world", "gravity"], -1],
      ["an empty title", ["title"], ""],
      ["a title over the limit", ["title"], "A".repeat(SCHEMA_LIMITS.titleLengthMax + 1)],
      ["a title with a character outside the glyph set", ["title"], "caf\u00e9 \u2603"],
      ["an unknown enum value", ["entityDefs", "ghost_enemy", "kind"], "dragon"],
      ["a null for a boolean", ["world", "wrap"], null],
      ["a number for a row", ["levels", "level_one", "rows", 0], 5],
      ["an object with an extra key", ["world"], { gravity: 1, wrap: false, extra: 1 }],
      ["an object missing a key", ["world"], { gravity: 1 }],
      [
        "a behavior of an unknown type",
        ["entityDefs", "ghost_enemy", "behaviors", 0],
        { type: "explode" },
      ],
      ["a wrong-shaped action", ["rules", "grab_coin", "actions", 0], { type: "add_counter" }],
      ["undefined", ["title"], undefined],
    ])("set with %s", (_name, path, value) => {
      // `undefined` is a present key with no JSON value: the value check or the key check rejects it.
      reject(set(path, value), ["op_bad_value", "missing_key", "not_json"]);
    });

    it("add with an entry of the wrong shape", () => {
      reject(add(["entityDefs"], { id: "no_other_fields" }), ["op_bad_value"]);
      reject(add(["entityDefs"], "just_a_string"), ["op_bad_value"]);
      reject(add(["entityDefs"], null), ["op_bad_value"]);
      reject(add(["rules"], { ...rule(), extra: 1 }), ["op_bad_value"]);
    });

    it("add with an entry that has no id", () => {
      const { id: _id, ...noId } = entityDef();
      reject(add(["entityDefs"], noId), ["op_bad_value"]);
    });

    it("add with an entry of another collection's shape", () => {
      reject(add(["rules"], entityDef()), ["op_bad_value"]);
      reject(add(["counters"], rule()), ["op_bad_value"]);
    });

    it("add of a starting item that is not an id", () => {
      reject(add(["startingItems"], "Not An Id"), ["op_bad_value", "bad_id"]);
      reject(add(["startingItems"], 5), ["op_bad_value", "wrong_type"]);
    });

    it("add whose entry breaks a limit of the entry itself", () => {
      reject(add(["counters"], { ...counter(), max: SCHEMA_LIMITS.scoreMax + 1 }), [
        "op_bad_value",
      ]);
      reject(
        add(["entityDefs"], {
          ...entityDef(),
          behaviors: Array.from({ length: 4 }, () => ({ type: "lifetime", frames: 1 })),
        }),
        ["op_bad_value"],
      );
    });

    it("remove with an id that breaks the id rule", () => {
      reject(remove(["rules"], "Bad Id"), ["bad_id", "op_bad_value"]);
      reject(remove(["rules"], 7), ["wrong_type", "op_bad_value", "bad_id"]);
      reject(remove(["rules"], ""), ["bad_id", "op_bad_value"]);
    });

    it("switch_template with an id that breaks the template id rule", () => {
      for (const bad of ["Bad_Id", "under_score", "", "-lead", "trail-", 5, null]) {
        reject(sw(bad), ["bad_template_id", "op_bad_value", "wrong_type"]);
      }
    });

    it("compose with a value that is not a plain object", () => {
      for (const bad of [null, [], "recipe", 5, true, new Date(0), new Map()]) {
        reject(compose(bad), ["op_bad_value", "wrong_type"]);
      }
    });
  });
});

// ----- the parser is total, pure, and deterministic (R5.6) -----

describe("parseOps is total, does not modify its input, and is deterministic (R5.6)", () => {
  const hostile: [string, unknown][] = [
    ["undefined", undefined],
    ["a function", () => 1],
    ["a symbol", Symbol("x")],
    ["a BigInt", BigInt(1)],
    ["a list holding a function", [() => 1]],
    ["a list holding a symbol", [Symbol("x")]],
    ["a list holding a BigInt", [BigInt(1)]],
    [
      "an op with a throwing getter",
      [
        {
          get type(): string {
            throw new Error("boom");
          },
        },
      ],
    ],
    [
      "an op whose path has a throwing getter",
      [
        {
          type: "set",
          get path(): unknown {
            throw new Error("boom");
          },
          value: 1,
        },
      ],
    ],
    [
      "a circular value",
      (() => {
        const o: Json = { type: "compose" };
        o.recipe = o;
        return [o];
      })(),
    ],
    [
      "a list with a Proxy op that throws",
      [
        new Proxy(
          {},
          {
            get() {
              throw new Error("boom");
            },
            ownKeys() {
              throw new Error("boom");
            },
          },
        ),
      ],
    ],
  ];

  for (const [name, value] of hostile) {
    it(`does not throw on ${name}`, () => {
      expect(() => run(value)).not.toThrow();
      const result = run(value);
      // Everything here is hostile or malformed, but a circular compose value is still a plain object.
      if (name !== "a circular value") expect(result.ok).toBe(false);
    });
  }

  it("does not modify a frozen valid or invalid input", () => {
    const valid = deepFreeze(structuredClone(MIXED_VALID));
    const invalid = deepFreeze([set(["title"], "A"), set(["schemaVersion"], 2)]);
    expect(() => run(valid)).not.toThrow();
    expect(() => run(invalid)).not.toThrow();
    expect(run(valid).ok).toBe(true);
    expect(run(invalid).ok).toBe(false);
  });

  it("leaves a mutable input deep-equal to its copy", () => {
    const input = structuredClone(MIXED_VALID);
    const copy = structuredClone(MIXED_VALID);
    run(input);
    expect(input).toStrictEqual(copy);
    const bad = [set(["title"], "A"), { type: "nope" }];
    const badCopy = structuredClone(bad);
    run(bad);
    expect(bad).toStrictEqual(badCopy);
  });

  it("returns equal results for equal input, including the order of error entries", () => {
    const bad = [set(["title"], "A"), { type: "nope" }, set(["schemaVersion"], 1)];
    expect(run(bad)).toStrictEqual(run(structuredClone(bad)));
    expect(run(MIXED_VALID)).toStrictEqual(run(structuredClone(MIXED_VALID)));
  });
});

// ----- the JSON round trip (R5.10) -----

describe("a valid list round-trips through JSON unchanged (R5.10)", () => {
  const lists: [string, Json[]][] = [
    ["every op type", MIXED_VALID],
    ["a compose", [compose({ schemaVersion: 1, title: "FULL", levels: [] })]],
    [
      "adds of every collection",
      [
        add(["entityDefs"], entityDef()),
        add(["rules"], rule()),
        add(["counters"], counter()),
        add(["assets"], tileAsset()),
        add(["assets"], sfxAsset()),
        add(["assets"], musicAsset()),
        add(["artSlots"], artSlot()),
        add(["audioSlots"], audioSlot()),
        add(["startingItems"], "key_item"),
        add(["levels", "level_one", "placements"], placement()),
        add(["levels", "level_one", "areas"], area()),
        add(["levels", "level_one", "spawners"], spawner()),
      ],
    ],
    [
      "sets with paths that hold indices",
      [
        set(["entityDefs", "ghost_enemy", "behaviors", 0], { type: "lifetime", frames: 9 }),
        set(["levels", "level_one", "rows", 3], "........"),
      ],
    ],
    ["the empty list", []],
  ];

  for (const [name, list] of lists) {
    it(`returns an op list deep-equal to the input: ${name}`, () => {
      const result = run(list);
      expect(result.ok).toBe(true);
      if (result.ok) expect(result.value).toStrictEqual(list);
    });

    it(`gives the same list after a JSON round trip: ${name}`, () => {
      const viaJson = JSON.parse(JSON.stringify(list)) as unknown;
      const direct = run(list);
      const roundTripped = run(viaJson);
      expect(roundTripped.ok).toBe(true);
      expect(roundTripped).toStrictEqual(direct);
      if (roundTripped.ok)
        expect(JSON.parse(JSON.stringify(roundTripped.value))).toStrictEqual(list);
    });
  }

  it("does not add, drop, or rename keys of any op", () => {
    const result = run(MIXED_VALID);
    if (!result.ok) throw new Error("expected ok");
    result.value.forEach((op, i) => {
      expect(Object.keys(op).sort()).toEqual(Object.keys(MIXED_VALID[i] ?? {}).sort());
    });
  });

  it("round-trips a list of opsPerEditMax ops", () => {
    const ops = Array.from({ length: SCHEMA_LIMITS.opsPerEditMax }, (_, i) =>
      set(["levels", "level_one", "rows", i % SCHEMA_LIMITS.levelHeightMax], "........"),
    );
    const result = run(JSON.parse(JSON.stringify(ops)));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value).toStrictEqual(ops);
  });
});

// ----- errors never copy free text from the input (R5.9) -----

describe("parseOps errors hold only codes, op positions, and paths (R5.9)", () => {
  const SECRET = "Secret Free Text #7 <script>";
  const SECRET_ID = "secret-free-text-key";

  // One malformed list for each way to put free text into an op.
  const hostileLists: [string, unknown][] = [
    ["an unknown type", [{ type: SECRET }]],
    ["an unknown key name", [{ ...set(["title"], "A"), [SECRET]: 1 }]],
    ["an unknown key in an entry", [add(["rules"], { ...rule(), [SECRET]: 1 })]],
    ["a bad path segment", [set(["player", SECRET], 1)]],
    ["a bad field name", [set([SECRET], 1)]],
    ["a bad collection name", [add([SECRET], rule())]],
    ["a bad id segment", [set(["entityDefs", SECRET, "damage"], 1)]],
    ["a bad value", [set(["title"], SECRET.repeat(5))]],
    ["a bad enum value", [set(["entityDefs", "ghost_enemy", "kind"], SECRET)]],
    ["a bad remove id", [remove(["rules"], SECRET)]],
    ["a bad template id", [sw(SECRET)]],
    ["a non-object op that is a string", [SECRET]],
    ["a bad compose value", [compose(SECRET)]],
    ["a non-array list", SECRET],
    ["a bad value inside a later op", [set(["title"], "OK"), set(["player", "health"], SECRET)]],
    ["a bad entry id", [add(["entityDefs"], { ...entityDef(), id: SECRET })]],
    ["a bad starting item", [add(["startingItems"], SECRET)]],
    ["a bad type next to a good one", [{ type: SECRET, path: [SECRET], value: SECRET }]],
  ];

  for (const [name, input] of hostileLists) {
    it(`copies nothing from ${name}`, () => {
      const result = run(input);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      const text = JSON.stringify(result.error);
      expect(text).not.toContain("Secret");
      expect(text).not.toContain("script");
      expect(text).not.toContain("#7");
      for (const entry of result.error) {
        expect(ERROR_CODES).toContain(entry.code);
        expect(
          Object.keys(entry).every((key) => key === "code" || key === "path" || key === "op"),
        ).toBe(true);
        for (const segment of entry.path) {
          expect(["string", "number"]).toContain(typeof segment);
        }
      }
    });
  }

  it("does not copy a rejected id-shaped key name either (ids are copied only when they passed the id rule)", () => {
    const result = run([{ ...set(["title"], "A"), [SECRET_ID]: 1 }]);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(JSON.stringify(result.error)).not.toContain("free-text");
  });

  it("holds only schema field names, indices, and ids that passed the id rule in a path", () => {
    const result = run([set(["entityDefs", "ghost_enemy", "behaviors", 9], { type: "win" })]);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    for (const entry of result.error) {
      for (const segment of entry.path) {
        if (typeof segment === "string") expect(segment).toMatch(/^[a-zA-Z][a-zA-Z0-9_]*$/);
      }
    }
  });

  it("gives every error a code from the fixed list, a path array, and an integer op or no op", () => {
    const inputs: unknown[] = [
      SECRET,
      [7, { type: "x" }],
      [set(["title"], "A"), sw()],
      Array.from({ length: SCHEMA_LIMITS.opsPerEditMax + 1 }, () => 0),
    ];
    for (const input of inputs) {
      for (const entry of errorsOf(input)) {
        expect(ERROR_CODES).toContain(entry.code);
        expect(Array.isArray(entry.path)).toBe(true);
        if ("op" in entry) expect(Number.isInteger(entry.op)).toBe(true);
      }
    }
  });

  it("omits op for list-level errors and sets it for op errors", () => {
    expect("op" in (errorsOf("nope")[0] ?? {})).toBe(false);
    expect(errorsOf([set(["title"], "OK"), { type: "nope" }])[0]?.op).toBe(1);
  });
});
