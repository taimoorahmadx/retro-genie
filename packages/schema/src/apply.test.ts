// Pins `applyOps` (design "Edit operations", R5.11 to R5.21): every op type applies, a start op
// replaces the working copy, ids in paths resolve against the working copy, only the final copy is
// validated, and the input recipe, ops, context, and catalog are never changed.
//
// Shapes: `applyOps(recipe, ops, ctx)` returns `{ ok: true, value }` or `{ ok: false, error }`,
// where `error` is a list of `{ code, path, op? }` (the `ok`/`err` helpers of `errors.ts`). The ops
// are the plain objects of `parseOps`. `ctx` is the `EditContext` of `validate.ts`.
// Where the design gives no path for an apply error (R5.18 gives only "an error code and the op
// position"), a test pins the code and the op position, not the path.
// Spec: game-schema-and-template-system, task 4.2. Requirements 5.11 to 5.21.
import { describe, expect, it } from "vitest";
import { applyOps } from "./apply";
import { ERROR_CODES } from "./errors";
import { LIMIT_CODES, SCHEMA_LIMITS } from "./limits";
import type { Recipe } from "./recipe";
import { standInSizeFns } from "./stand-in";
import { type EditContext, type ValidRecipe, validateRecipe } from "./validate";
import { deepFreeze, PALETTE_IDS } from "./vocabulary";

type Json = Record<string, unknown>;
type Seg = string | number;
interface Found {
  readonly code: string;
  readonly path: readonly Seg[];
  readonly op?: number;
}

// ----- fixture: one hand-written valid recipe -----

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

const BASE_CTX: EditContext = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };

function validated(input: unknown, ctx: EditContext = BASE_CTX): ValidRecipe {
  const r = validateRecipe(input, ctx);
  if (!r.ok) throw new Error(`fixture is not valid: ${JSON.stringify(r.error)}`);
  return r.value;
}

const VALID: ValidRecipe = validated(BASE);
const TEMPLATE: ValidRecipe = validated({
  ...structuredClone(BASE),
  templateId: "tpl-a",
  title: "OTHER GAME",
});
const CTX: EditContext = {
  catalog: [{ id: "tpl-a", recipe: TEMPLATE }],
  limits: SCHEMA_LIMITS,
  sizeFns: standInSizeFns,
};

// ----- op builders -----

const set = (path: readonly Seg[], value: unknown): Json => ({ type: "set", path, value });
const add = (path: readonly Seg[], entry: unknown): Json => ({ type: "add", path, entry });
const remove = (path: readonly Seg[], id: string): Json => ({ type: "remove", path, id });
const switchTemplate = (templateId: string): Json => ({ type: "switch_template", templateId });
const compose = (recipe: unknown): Json => ({ type: "compose", recipe });

const PATROL = { type: "patrol", axis: "x", speed: 128, ledgeTurn: false };
const BAD_SLOT = { type: "play_sound", slot: "no_such_slot" };

const entityDef = (id: string, artSlot = "blob_art"): Json => ({
  id,
  kind: "enemy",
  role: "neutral",
  size: 8,
  artSlot,
  gravity: false,
  health: 1,
  damage: 0,
  reward: null,
  behaviors: [],
});

// ----- helpers -----

function expectOk(result: ReturnType<typeof applyOps>): Recipe {
  expect(result.ok, result.ok ? "" : JSON.stringify(result.error)).toBe(true);
  if (!result.ok) throw new Error("not ok");
  return result.value;
}
function errorsOf(result: ReturnType<typeof applyOps>): readonly Found[] {
  expect(result.ok, "an error was expected, but the edit was accepted").toBe(false);
  return result.ok ? [] : (result.error as readonly Found[]);
}
function expectErrorAt(
  result: ReturnType<typeof applyOps>,
  code: string,
  op: number,
  oneOf: readonly string[] = [code],
): void {
  const errors = errorsOf(result);
  expect(
    errors.some((e) => oneOf.includes(e.code) && e.op === op),
    `${oneOf.join(" or ")} at op ${op} in ${JSON.stringify(errors)}`,
  ).toBe(true);
}
function pathStartsWith(path: readonly Seg[], prefix: readonly Seg[]): boolean {
  return prefix.length <= path.length && prefix.every((s, i) => path[i] === s);
}
// Every object and array reachable from `root`, by identity.
function objectsIn(root: unknown, seen = new Set<object>()): Set<object> {
  if (typeof root !== "object" || root === null || seen.has(root)) return seen;
  seen.add(root);
  for (const child of Object.values(root)) objectsIn(child, seen);
  return seen;
}
function shareNoObject(a: unknown, b: unknown): boolean {
  const first = objectsIn(a);
  for (const o of objectsIn(b)) if (first.has(o)) return false;
  return true;
}
const snapshot = (x: unknown): string => JSON.stringify(x);

// ----- the fixture itself -----

describe("applyOps fixture", () => {
  it("the base recipe and the template are valid", () => {
    expect(validateRecipe(BASE, BASE_CTX).ok).toBe(true);
    expect(TEMPLATE.title).toBe("OTHER GAME");
  });
});

// ----- each op type applies -----

describe("applyOps: each op type applies", () => {
  it("set changes a top-level field", () => {
    const value = expectOk(applyOps(VALID, [set(["title"], "NEW TITLE")], CTX));
    expect(value.title).toBe("NEW TITLE");
    expect({ ...value, title: BASE.title }).toEqual(BASE);
  });

  it("set resolves an entry id in the path against the working copy", () => {
    const value = expectOk(applyOps(VALID, [set(["entityDefs", "ghost_enemy", "health"], 2)], CTX));
    expect(value.entityDefs.find((d) => d.id === "ghost_enemy")?.health).toBe(2);
    expect(value.entityDefs.find((d) => d.id === "star_coin")?.health).toBe(1);
  });

  it("set addresses one entry of an array without ids by index", () => {
    const value = expectOk(
      applyOps(
        VALID,
        [
          set(["rules", "grab_coin", "actions", 0], {
            type: "add_counter",
            counter: "score",
            amount: 20,
          }),
        ],
        CTX,
      ),
    );
    expect(value.rules[0]?.actions[0]).toEqual({
      type: "add_counter",
      counter: "score",
      amount: 20,
    });
  });

  it("set replaces a whole array without ids", () => {
    const actions = [{ type: "add_counter", counter: "score", amount: 5 }];
    const value = expectOk(applyOps(VALID, [set(["rules", "grab_coin", "actions"], actions)], CTX));
    expect(value.rules[0]?.actions).toEqual(actions);
  });

  it("add appends an entry to a top-level collection", () => {
    const counter = { id: "lives", label: "LIVES", start: 0, max: 9 };
    const value = expectOk(applyOps(VALID, [add(["counters"], counter)], CTX));
    expect(value.counters).toEqual([...BASE.counters, counter]);
  });

  it("add appends an entry to a collection of a level, selected by the level id", () => {
    const area = { id: "new_zone", x: 0, y: 0, w: 2, h: 2 };
    const value = expectOk(applyOps(VALID, [add(["levels", "level_one", "areas"], area)], CTX));
    expect(value.levels[0]?.areas.map((a) => a.id)).toEqual(["exit_zone", "new_zone"]);
  });

  it("remove deletes an entry named by id", () => {
    const value = expectOk(
      applyOps(VALID, [remove(["levels", "level_one", "areas"], "exit_zone")], CTX),
    );
    expect(value.levels[0]?.areas).toEqual([]);
    expect(value.levels[0]?.placements).toEqual(BASE.levels[0]?.placements);
  });

  it("switch_template replaces the recipe with the catalog seed", () => {
    const value = expectOk(applyOps(VALID, [switchTemplate("tpl-a")], CTX));
    expect(value).toEqual(TEMPLATE);
  });

  it("switch_template is applied first, then the other ops apply to the copy", () => {
    const value = expectOk(
      applyOps(VALID, [switchTemplate("tpl-a"), set(["title"], "AFTER")], CTX),
    );
    expect(value.title).toBe("AFTER");
    expect(value.templateId).toBe("tpl-a");
    expect(TEMPLATE.title).toBe("OTHER GAME");
  });

  it("compose replaces the recipe with a copy of its value", () => {
    const recipe = { ...structuredClone(BASE), title: "COMPOSED" };
    const value = expectOk(applyOps(VALID, [compose(recipe)], CTX));
    expect(value).toEqual(recipe);
    recipe.title = "CHANGED AFTER";
    expect(value.title).toBe("COMPOSED");
    expect(shareNoObject(value, recipe)).toBe(true);
  });

  it("compose is applied first, then the other ops apply to the copy", () => {
    const recipe = { ...structuredClone(BASE), title: "COMPOSED" };
    const counter = { id: "lives", label: "LIVES", start: 0, max: 9 };
    const value = expectOk(applyOps(VALID, [compose(recipe), add(["counters"], counter)], CTX));
    expect(value.counters.map((c) => c.id)).toEqual(["score", "lives"]);
    expect(recipe.counters).toHaveLength(1);
  });

  it("ops apply in list order, each to what the earlier ops left", () => {
    const value = expectOk(
      applyOps(VALID, [set(["title"], "FIRST"), set(["title"], "SECOND")], CTX),
    );
    expect(value.title).toBe("SECOND");
    // An id added by one op can be used in a path by the next.
    const counter = { id: "lives", label: "LIVES", start: 0, max: 9 };
    const chained = expectOk(
      applyOps(VALID, [add(["counters"], counter), set(["counters", "lives", "max"], 5)], CTX),
    );
    expect(chained.counters.find((c) => c.id === "lives")?.max).toBe(5);
  });
});

// ----- empty list, compose, and the shape of results (R5.13, R5.16) -----

describe("applyOps: empty list and compose", () => {
  it("an empty op list on a valid recipe gives an equal recipe", () => {
    expect(expectOk(applyOps(VALID, [], CTX))).toEqual(BASE);
  });

  it("an empty op list on a recipe the validator rejects gives an error", () => {
    const broken = structuredClone(BASE) as unknown as Json;
    delete broken.skin;
    const errors = errorsOf(applyOps(broken as never, [], CTX));
    expect(errors.length).toBeGreaterThan(0);
  });

  it("compose of a valid recipe returns an equal recipe", () => {
    expect(expectOk(applyOps(VALID, [compose(structuredClone(BASE))], CTX))).toEqual(BASE);
  });

  it("compose of an invalid recipe is rejected with the validator's error", () => {
    const broken = structuredClone(BASE) as unknown as Json;
    delete broken.skin;
    const errors = errorsOf(applyOps(VALID, [compose(broken)], CTX));
    expect(errors.some((e) => e.code === "missing_key" && pathStartsWith(e.path, ["skin"]))).toBe(
      true,
    );
  });

  it("an ok result passes validateRecipe with the same context", () => {
    const value = expectOk(applyOps(VALID, [set(["title"], "CHECKED")], CTX));
    expect(validateRecipe(value, CTX).ok).toBe(true);
  });
});

// ----- errors that name an op position (R5.17, R5.18) -----

describe("applyOps: failing ops carry their position", () => {
  it("an unknown template id gives op_unknown_template at the op", () => {
    expectErrorAt(applyOps(VALID, [switchTemplate("no-such-tpl")], CTX), "op_unknown_template", 0);
  });

  it("an empty catalog knows no template", () => {
    expectErrorAt(applyOps(VALID, [switchTemplate("tpl-a")], BASE_CTX), "op_unknown_template", 0);
  });

  it("set on a missing entry gives op_unknown_entry", () => {
    expectErrorAt(
      applyOps(VALID, [set(["entityDefs", "no_such", "health"], 2)], CTX),
      "op_unknown_entry",
      0,
    );
  });

  it("set on a missing entry of a level collection gives op_unknown_entry", () => {
    expectErrorAt(
      applyOps(VALID, [set(["levels", "no_such_level", "start"], { x: 1, y: 1 })], CTX),
      "op_unknown_entry",
      0,
    );
  });

  it("remove of a missing entry gives op_unknown_entry", () => {
    expectErrorAt(applyOps(VALID, [remove(["entityDefs"], "no_such")], CTX), "op_unknown_entry", 0);
  });

  it("add of an id that already exists gives op_duplicate_entry", () => {
    const counter = { id: "score", label: "AGAIN", start: 0, max: 9 };
    expectErrorAt(applyOps(VALID, [add(["counters"], counter)], CTX), "op_duplicate_entry", 0);
  });

  it("an id removed by an earlier op is unknown to a later op", () => {
    expectErrorAt(
      applyOps(
        VALID,
        [
          remove(["levels", "level_one", "areas"], "exit_zone"),
          set(["levels", "level_one", "areas", "exit_zone", "w"], 1),
        ],
        CTX,
      ),
      "op_unknown_entry",
      1,
    );
  });

  it("an id added by an earlier op is a duplicate for a later add", () => {
    const counter = { id: "lives", label: "LIVES", start: 0, max: 9 };
    expectErrorAt(
      applyOps(VALID, [add(["counters"], counter), add(["counters"], counter)], CTX),
      "op_duplicate_entry",
      1,
    );
  });

  it("the position is that of the failing op, not of the first op", () => {
    expectErrorAt(
      applyOps(VALID, [set(["title"], "FINE"), remove(["counters"], "no_such")], CTX),
      "op_unknown_entry",
      1,
    );
  });

  it("an index past the end of the array is rejected at the op", () => {
    // The design leaves the code open between a bad index and an unknown entry.
    expectErrorAt(
      applyOps(VALID, [set(["entityDefs", "ghost_enemy", "behaviors", 2], PATROL)], CTX),
      "op_bad_index",
      0,
      ["op_bad_index", "op_unknown_entry"],
    );
  });

  it("a failing op leaves no recipe, even when other ops would apply", () => {
    const result = applyOps(VALID, [set(["title"], "FINE"), remove(["counters"], "no_such")], CTX);
    expect(result.ok).toBe(false);
    expect("value" in result).toBe(false);
  });
});

// ----- parser errors are returned unchanged in kind (R5.12) -----

describe("applyOps: a list the parser rejects is rejected", () => {
  it("a value that is not an array gives ops_not_array and no recipe", () => {
    const errors = errorsOf(applyOps(VALID, "not a list", CTX));
    expect(errors.some((e) => e.code === "ops_not_array")).toBe(true);
  });

  it("a malformed op gives its parser code at its position", () => {
    expectErrorAt(
      applyOps(VALID, [set(["title"], "FINE"), { type: "explode" }], CTX),
      "op_bad_type",
      1,
    );
  });

  it("a start op that is not first is rejected", () => {
    expectErrorAt(
      applyOps(VALID, [set(["title"], "X"), switchTemplate("tpl-a")], CTX),
      "op_start_not_first",
      1,
    );
  });

  it("a list over the op limit is rejected", () => {
    const ops = Array.from({ length: SCHEMA_LIMITS.opsPerEditMax + 1 }, () => set(["title"], "X"));
    const errors = errorsOf(applyOps(VALID, ops, CTX));
    expect(errors.some((e) => e.code === LIMIT_CODES.opsPerEditMax)).toBe(true);
  });

  it("hostile op lists give an error and do not throw", () => {
    for (const hostile of [
      undefined,
      null,
      7,
      "x",
      {},
      () => 1,
      Symbol("s"),
      [undefined],
      [null],
    ]) {
      expect(() => applyOps(VALID, hostile, CTX)).not.toThrow();
      expect(applyOps(VALID, hostile, CTX).ok).toBe(false);
    }
  });
});

// ----- references and the final validation (R5.15, R5.19) -----

describe("applyOps: only the final recipe is validated", () => {
  const REMOVE_SLOT = remove(["audioSlots"], "blip_slot");
  const FIX_RULE = set(
    ["rules", "grab_coin", "actions"],
    [{ type: "add_counter", counter: "score", amount: 10 }],
  );

  it("a remove that leaves a dangling reference is rejected with each dangling path", () => {
    const errors = errorsOf(applyOps(VALID, [REMOVE_SLOT], CTX));
    const dangling = errors.filter((e) => e.code === "unknown_reference");
    expect(dangling.length).toBeGreaterThan(0);
    expect(dangling.some((e) => pathStartsWith(e.path, ["rules", 0, "actions", 1]))).toBe(true);
  });

  it("the same remove is accepted when a later op fixes every reference", () => {
    const value = expectOk(applyOps(VALID, [REMOVE_SLOT, FIX_RULE], CTX));
    expect(value.audioSlots.map((s) => s.id)).toEqual(["tune_slot"]);
    expect(value.rules[0]?.actions).toHaveLength(1);
  });

  it("the fixing op may also come first", () => {
    expectOk(applyOps(VALID, [FIX_RULE, REMOVE_SLOT], CTX));
  });

  it("an intermediate invalid state is allowed when the final recipe is valid", () => {
    // Between the two ops the new definition names an art slot that does not exist yet.
    const slot = { id: "new_art", frames: [["blob"]] };
    const value = expectOk(
      applyOps(
        VALID,
        [add(["entityDefs"], entityDef("new_def", "new_art")), add(["artSlots"], slot)],
        CTX,
      ),
    );
    expect(value.entityDefs.map((d) => d.id)).toEqual(["ghost_enemy", "star_coin", "new_def"]);
    expect(value.artSlots.map((s) => s.id)).toEqual(["blob_art", "new_art"]);
  });

  it("the same two ops are rejected when the second one is missing", () => {
    const errors = errorsOf(
      applyOps(VALID, [add(["entityDefs"], entityDef("new_def", "new_art"))], CTX),
    );
    expect(errors.some((e) => e.code === "unknown_reference")).toBe(true);
  });

  it("an invalid final recipe gives validator codes with recipe paths", () => {
    const errors = errorsOf(
      applyOps(VALID, [set(["rules", "grab_coin", "actions", 1], BAD_SLOT)], CTX),
    );
    expect(
      errors.some(
        (e) => e.code === "unknown_reference" && pathStartsWith(e.path, ["rules", 0, "actions", 1]),
      ),
    ).toBe(true);
  });
});

// ----- size cap (R5.20) -----

describe("applyOps: the size gate applies to the final recipe", () => {
  // Small until the recipe holds a third entity definition.
  const sized = (limit: number): EditContext["sizeFns"] => {
    const size = (r: Recipe): number => (r.entityDefs.length > 2 ? limit + 1 : 100);
    return { decompressed: size, encoded: size };
  };

  it("an edit that pushes the recipe over the decompressed cap is rejected", () => {
    const ctx: EditContext = {
      catalog: [],
      limits: SCHEMA_LIMITS,
      sizeFns: sized(SCHEMA_LIMITS.cartridgeDecompressedMax),
    };
    expect(validateRecipe(BASE, ctx).ok).toBe(true);
    const errors = errorsOf(
      applyOps(validated(BASE, ctx), [add(["entityDefs"], entityDef("third_def"))], ctx),
    );
    expect(errors.some((e) => e.code === "decompressed_too_large")).toBe(true);
  });

  it("an edit that pushes the recipe over the encoded cap is rejected", () => {
    const encoded = (r: Recipe): number => (r.entityDefs.length > 2 ? 1_000_000 : 100);
    const ctx: EditContext = {
      catalog: [],
      limits: SCHEMA_LIMITS,
      sizeFns: {
        decompressed: () => 100,
        encoded,
      },
    };
    const errors = errorsOf(
      applyOps(validated(BASE, ctx), [add(["entityDefs"], entityDef("third_def"))], ctx),
    );
    expect(errors.some((e) => e.code === "encoded_too_large")).toBe(true);
  });

  it("a composed recipe over the cap is rejected", () => {
    const ctx: EditContext = {
      catalog: [],
      limits: SCHEMA_LIMITS,
      sizeFns: sized(SCHEMA_LIMITS.cartridgeDecompressedMax),
    };
    const big = structuredClone(BASE);
    big.entityDefs.push(entityDef("third_def") as Recipe["entityDefs"][number]);
    const errors = errorsOf(applyOps(validated(BASE, ctx), [compose(big)], ctx));
    expect(errors.some((e) => e.code === "decompressed_too_large")).toBe(true);
  });
});

// ----- purity, atomicity, determinism (R5.11, R5.12, R5.14) -----

describe("applyOps: inputs are never changed", () => {
  const OK_OPS: readonly Json[] = [
    set(["title"], "PURE"),
    add(["counters"], { id: "lives", label: "LIVES", start: 0, max: 9 }),
    remove(["levels", "level_one", "areas"], "exit_zone"),
  ];
  const BAD_OPS: readonly Json[] = [set(["title"], "PURE"), remove(["counters"], "no_such")];

  function frozenInputs(ops: readonly Json[]) {
    const recipe = deepFreeze(structuredClone(VALID)) as ValidRecipe;
    const catalogRecipe = deepFreeze(structuredClone(TEMPLATE)) as ValidRecipe;
    const opList = deepFreeze(structuredClone(ops));
    const ctx: EditContext = deepFreeze({
      catalog: [{ id: "tpl-a", recipe: catalogRecipe }],
      limits: SCHEMA_LIMITS,
      sizeFns: standInSizeFns,
    });
    return { recipe, opList, ctx, catalogRecipe };
  }

  it("frozen recipe, ops, and context give the same result and no throw after ok", () => {
    const { recipe, opList, ctx } = frozenInputs(OK_OPS);
    const before = snapshot({ recipe, opList, ctx });
    expect(() => applyOps(recipe, opList, ctx)).not.toThrow();
    expect(applyOps(recipe, opList, ctx).ok).toBe(true);
    expect(snapshot({ recipe, opList, ctx })).toBe(before);
  });

  it("frozen inputs stay unchanged after an error", () => {
    const { recipe, opList, ctx } = frozenInputs(BAD_OPS);
    const before = snapshot({ recipe, opList, ctx });
    expect(() => applyOps(recipe, opList, ctx)).not.toThrow();
    expect(applyOps(recipe, opList, ctx).ok).toBe(false);
    expect(snapshot({ recipe, opList, ctx })).toBe(before);
  });

  it("the catalog and the compose value are unchanged when a start op is followed by edits", () => {
    const composed = { ...structuredClone(BASE), title: "COMPOSED" };
    const ops = [
      switchTemplate("tpl-a"),
      set(["title"], "AFTER"),
      add(["counters"], { id: "lives", label: "LIVES", start: 0, max: 9 }),
    ];
    const catalogBefore = snapshot(CTX.catalog);
    const opsBefore = snapshot(ops);
    expectOk(applyOps(VALID, ops, CTX));
    expect(snapshot(CTX.catalog)).toBe(catalogBefore);
    expect(snapshot(ops)).toBe(opsBefore);

    const composeOps = [compose(composed), set(["title"], "AFTER")];
    const composeBefore = snapshot(composeOps);
    expectOk(applyOps(VALID, composeOps, CTX));
    expect(snapshot(composeOps)).toBe(composeBefore);
  });

  it("an ok recipe shares no mutable object with the input recipe", () => {
    const value = expectOk(applyOps(VALID, [set(["title"], "COPY")], CTX));
    expect(shareNoObject(value, VALID)).toBe(true);
  });

  it("an ok recipe shares no mutable object with the catalog", () => {
    const fromSeed = expectOk(applyOps(VALID, [switchTemplate("tpl-a")], CTX));
    expect(shareNoObject(fromSeed, TEMPLATE)).toBe(true);
    expect(shareNoObject(fromSeed, CTX.catalog)).toBe(true);
    const edited = expectOk(
      applyOps(VALID, [switchTemplate("tpl-a"), set(["title"], "AFTER")], CTX),
    );
    expect(shareNoObject(edited, TEMPLATE)).toBe(true);
  });

  it("an ok recipe shares no mutable object with the ops", () => {
    const entry = { id: "lives", label: "LIVES", start: 0, max: 9 };
    const ops = [add(["counters"], entry)];
    const value = expectOk(applyOps(VALID, ops, CTX));
    expect(shareNoObject(value, ops)).toBe(true);
    entry.label = "CHANGED";
    expect(value.counters.find((c) => c.id === "lives")?.label).toBe("LIVES");
  });

  it("mutating the returned recipe changes neither the input nor the catalog", () => {
    const value = expectOk(applyOps(VALID, [switchTemplate("tpl-a")], CTX)) as Recipe;
    value.title = "MUTATED";
    value.counters.push({ id: "extra", label: "X", start: 0, max: 1 });
    expect(TEMPLATE.title).toBe("OTHER GAME");
    expect(TEMPLATE.counters).toHaveLength(1);
    expect(VALID.title).toBe("TEST GAME");
  });

  it("the same recipe, ops, and context give deep-equal results, errors included", () => {
    expect(applyOps(VALID, OK_OPS, CTX)).toEqual(applyOps(VALID, OK_OPS, CTX));
    expect(applyOps(VALID, BAD_OPS, CTX)).toEqual(applyOps(VALID, BAD_OPS, CTX));
    const dangling = [remove(["audioSlots"], "blip_slot")];
    expect(applyOps(VALID, dangling, CTX)).toEqual(applyOps(VALID, dangling, CTX));
  });
});

// ----- error entries (R5.21) -----

describe("applyOps: error entries hold codes and positions, never input text", () => {
  it("every entry has a code from the fixed list and a path of safe segments", () => {
    const cases: readonly unknown[] = [
      [switchTemplate("no-such-tpl")],
      [remove(["entityDefs"], "no_such")],
      [add(["counters"], { id: "score", label: "AGAIN", start: 0, max: 9 })],
      [remove(["audioSlots"], "blip_slot")],
      [set(["title"], "FINE"), { type: "explode" }],
      "not a list",
    ];
    for (const ops of cases) {
      const errors = errorsOf(applyOps(VALID, ops, CTX));
      expect(errors.length).toBeGreaterThan(0);
      for (const e of errors) {
        expect(ERROR_CODES as readonly string[], JSON.stringify(e)).toContain(e.code);
        expect(Array.isArray(e.path), JSON.stringify(e)).toBe(true);
        for (const seg of e.path) {
          if (typeof seg === "number") {
            expect(Number.isInteger(seg) && seg >= 0, JSON.stringify(e)).toBe(true);
          } else {
            expect(seg, JSON.stringify(e)).toMatch(/^[A-Za-z][A-Za-z0-9_-]*$/);
          }
        }
        if (e.op !== undefined) expect(Number.isInteger(e.op) && e.op >= 0).toBe(true);
      }
    }
  });

  it("text from an op value is not copied into an error", () => {
    const secret = "SECRET TEXT";
    const errors = errorsOf(
      applyOps(
        VALID,
        [
          set(["rules", "grab_coin", "actions", 1], BAD_SLOT),
          add(["counters"], { id: "score", label: secret, start: 0, max: 9 }),
        ],
        CTX,
      ),
    );
    expect(JSON.stringify(errors)).not.toContain(secret);
    expect(JSON.stringify(errors)).not.toContain("no_such_slot");
  });
});
