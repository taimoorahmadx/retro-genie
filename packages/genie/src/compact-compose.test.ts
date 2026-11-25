import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  applyOps,
  deepFreeze,
  type Recipe,
  SCHEMA_LIMITS,
  SFX_PRESET_IDS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import { recipeJsonSchema } from "@retrogenie/schema/json-schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it } from "vitest";
import { compactJsonSchema, expandCompose } from "./compact-compose";
import { replyJsonSchema } from "./genie-response";
import { legacyLibrary } from "./test-helpers/legacy-library";
import { toCompact } from "./test-helpers/to-compact";

// Spec: ai-edit-pipeline, task 1.4. Requirements 3.5, 3.6, 3.7, 3.10, 4.2, 4.3 (design C3, C4).
// expandCompose takes the compact recipe (the value under the compose op's recipe key), not the
// whole op, and returns ok({ type: "compose", recipe }).

const TEMPLATE_IDS = [
  "haunted-forest-runner",
  "crypt-crawler",
  "falling-pumpkins",
  "cat-pizza-race",
] as const;

const CTX = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns } as const;
const fromHere = (relative: string): URL => new URL(relative, import.meta.url);
const readJson = (path: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(fromHere(path)), "utf8"));

const LIBRARY = legacyLibrary();

const loadSeed = (id: string): ValidRecipe => {
  const result = validateRecipe(readJson(`../../../templates/${id}.json`), CTX);
  if (!result.ok) throw new Error(`template ${id} is not valid: ${JSON.stringify(result.error)}`);
  return result.value;
};
const SEEDS = new Map<string, ValidRecipe>(TEMPLATE_IDS.map((id) => [id, loadSeed(id)]));
const seedOf = (id: string): ValidRecipe => {
  const seed = SEEDS.get(id);
  if (seed === undefined) throw new Error(`no seed ${id}`);
  return seed;
};

// One loose type for tests that edit hostile-shaped data and walk JSON Schemas by path.
// biome-ignore lint/suspicious/noExplicitAny: test-only access to untrusted-shape data
type Any = any;
type Loose = Record<string, Any>;
const compactOf = (id: string): Loose => structuredClone(toCompact(seedOf(id))) as unknown as Loose;

const expand = (compact: unknown) => expandCompose(compact, LIBRARY);
const codesOf = (compact: unknown): string[] => {
  const result = expand(compact);
  if (result.ok) throw new Error("expected an error result");
  return result.error.map((e) => e.code);
};
const expanded = (compact: unknown): Loose => {
  const result = expand(compact);
  if (!result.ok) throw new Error(`expected ok: ${JSON.stringify(result.error)}`);
  return result.value.recipe as Loose;
};

const FIELD_ORDER = [
  "schemaVersion",
  "engine",
  "engineVersion",
  "templateId",
  "title",
  "world",
  "player",
  "counters",
  "entityDefs",
  "rules",
  "winGoals",
  "loseGoals",
  "levels",
  "assets",
  "artSlots",
  "audioSlots",
  "skin",
  "startingItems",
];

const pad4 = (n: number): string => String(n).padStart(4, "0");

describe("expandCompose on the four seeds", () => {
  for (const id of TEMPLATE_IDS) {
    describe(id, () => {
      const seed = seedOf(id);

      it("returns ok with a compose op, and validateRecipe accepts the recipe", () => {
        const result = expand(toCompact(seed));
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.type).toBe("compose");
        const checked = validateRecipe(result.value.recipe, CTX);
        expect(checked.ok).toBe(true);
      });

      it("is accepted by applyOps as the first op on a different recipe", () => {
        const other = seedOf(id === "cat-pizza-race" ? "crypt-crawler" : "cat-pizza-race");
        const result = expand(toCompact(seed));
        if (!result.ok) throw new Error("expand failed");
        const applied = applyOps(other as Recipe, [result.value], CTX);
        expect(applied.ok).toBe(true);
      });

      it("sets the fixed header fields and keeps the schema field order", () => {
        const recipe = expanded(toCompact(seed));
        expect(Object.keys(recipe)).toEqual(FIELD_ORDER);
        expect(recipe.schemaVersion).toBe(1);
        expect(recipe.engine).toBe("arcade");
        expect(recipe.engineVersion).toBe(1);
        expect(recipe.templateId).toBe("composed");
        expect(recipe.title).toBe(seed.title);
      });

      it("keeps the art, legend, solid tiles, and sound slots pixel for pixel", () => {
        const recipe = expanded(toCompact(seed));
        const rowsOf = (assetId: string): unknown =>
          recipe.assets.find((a: Loose) => a.id === assetId)?.rows;
        const seedRows = (assetId: string): unknown =>
          (seed.assets as { id: string; kind: string; rows?: unknown }[]).find(
            (a) => a.id === assetId && a.kind === "tile",
          )?.rows;
        expect(recipe.artSlots).toHaveLength(seed.artSlots.length);
        for (const [i, slot] of seed.artSlots.entries()) {
          expect(recipe.artSlots[i].id).toBe(slot.id);
          expect(recipe.artSlots[i].frames).toHaveLength(slot.frames.length);
          for (const [f, frame] of slot.frames.entries()) {
            expect(recipe.artSlots[i].frames[f]).toHaveLength(frame.length);
            for (const [k, tile] of frame.entries()) {
              expect(rowsOf(recipe.artSlots[i].frames[f][k])).toEqual(seedRows(tile));
            }
          }
        }
        for (const [l, level] of seed.levels.entries()) {
          const out = recipe.levels[l];
          expect(out.id).toBe(level.id);
          expect(out.rows).toEqual(level.rows);
          expect(out.legend).toHaveLength(level.legend.length);
          for (const [e, entry] of level.legend.entries()) {
            expect(out.legend[e].ch).toBe(entry.ch);
            expect(rowsOf(out.legend[e].tile)).toEqual(seedRows(entry.tile));
          }
          expect(out.solidTiles).toHaveLength(level.solidTiles.length);
          for (const [s, tile] of level.solidTiles.entries()) {
            expect(rowsOf(out.solidTiles[s])).toEqual(seedRows(tile));
          }
        }
        expect(recipe.audioSlots).toEqual(seed.audioSlots);
      });

      it("copies the other fields unchanged", () => {
        const recipe = expanded(toCompact(seed));
        for (const key of [
          "world",
          "player",
          "counters",
          "entityDefs",
          "rules",
          "winGoals",
          "loseGoals",
          "startingItems",
        ] as const) {
          expect(recipe[key]).toEqual(seed[key]);
        }
        expect(recipe.skin).toEqual(seed.skin);
      });
    });
  }
});

describe("expandCompose recipe tile ids and assets", () => {
  it("names a tile 't' plus the 4-digit index of its library id in tileOrder", () => {
    const recipe = expanded(compactOf("haunted-forest-runner"));
    const names: string[] = [];
    for (const asset of recipe.assets as { id: string; kind: string; rows: string[] }[]) {
      expect(asset.kind).toBe("tile");
      expect(asset.id).toMatch(/^t[0-9]{4}$/);
      const index = Number(asset.id.slice(1));
      const libraryId = LIBRARY.tileOrder[index];
      expect(libraryId).toBeDefined();
      expect(asset.rows).toEqual(LIBRARY.tiles.get(libraryId ?? ""));
      names.push(asset.id);
    }
    expect(names).toEqual([...names].sort());
  });

  it("copies only the tiles the recipe references", () => {
    const compact = compactOf("cat-pizza-race");
    const referenced = new Set<string>();
    for (const level of compact.levels) {
      for (const entry of level.legend) referenced.add(entry.tile);
      for (const tile of level.solidTiles) referenced.add(tile);
    }
    for (const art of compact.art) {
      for (const frame of LIBRARY.sprites.get(art.sprite)?.frames ?? []) {
        for (const tile of frame) referenced.add(tile);
      }
    }
    const recipe = expanded(compact);
    const want = [...referenced].map((tile) => `t${pad4(LIBRARY.tileOrder.indexOf(tile))}`).sort();
    expect(recipe.assets.map((a: { id: string }) => a.id)).toEqual(want);
    expect(recipe.assets.length).toBeLessThan(LIBRARY.tiles.size);
  });

  it("leaves out title and skin.labelStyle when the compact recipe has none", () => {
    const compact = compactOf("falling-pumpkins");
    delete compact.title;
    delete compact.skin.labelStyle;
    const recipe = expanded(compact);
    expect(Object.hasOwn(recipe, "title")).toBe(false);
    expect(recipe.skin).toEqual({ palette: compact.skin.palette });
  });

  it("copies title and skin.labelStyle when present", () => {
    const recipe = expanded(compactOf("falling-pumpkins"));
    expect(recipe.title).toBe(seedOf("falling-pumpkins").title);
    expect(recipe.skin.labelStyle).toBe(seedOf("falling-pumpkins").skin.labelStyle);
  });

  it("accepts a console SFX preset for a sound", () => {
    const compact = compactOf("cat-pizza-race");
    const preset = SFX_PRESET_IDS[0] ?? "";
    compact.sounds = [{ id: "ding", preset }];
    expect(expanded(compact).audioSlots).toEqual([{ id: "ding", asset: null, preset }]);
  });

  it("accepts empty art and sounds lists", () => {
    const compact = compactOf("cat-pizza-race");
    compact.art = [];
    compact.sounds = [];
    const recipe = expanded(compact);
    expect(recipe.artSlots).toEqual([]);
    expect(recipe.audioSlots).toEqual([]);
  });
});

describe("expandCompose errors", () => {
  const HOSTILE: readonly [string, () => unknown][] = [
    ["null", () => null],
    ["undefined", () => undefined],
    ["a number", () => 5],
    ["a string", () => "compose"],
    ["a boolean", () => true],
    ["an empty array", () => []],
    ["an array with a number", () => [1]],
    ["an empty object", () => ({})],
    [
      "an object missing world",
      () => {
        const compact = compactOf("cat-pizza-race");
        delete compact.world;
        return compact;
      },
    ],
    [
      "an object missing levels",
      () => {
        const compact = compactOf("cat-pizza-race");
        delete compact.levels;
        return compact;
      },
    ],
    [
      "an own __proto__ key",
      () => JSON.parse('{"__proto__":{"polluted":true},"art":[],"sounds":[]}'),
    ],
    [
      "an own __proto__ key on a full compact recipe",
      () => {
        const text = JSON.stringify(compactOf("cat-pizza-race"));
        return JSON.parse(`{"__proto__":{"polluted":true},${text.slice(1)}`);
      },
    ],
    ["an unknown key", () => ({ ...compactOf("cat-pizza-race"), extra: 1 })],
    ["a full recipe with assets", () => structuredClone(seedOf("cat-pizza-race"))],
    [
      "a compact recipe that also has assets",
      () => ({ ...compactOf("cat-pizza-race"), assets: [] }),
    ],
    [
      "a compact recipe that also has artSlots",
      () => ({ ...compactOf("cat-pizza-race"), artSlots: [] }),
    ],
    [
      "a compact recipe that also has templateId",
      () => ({ ...compactOf("cat-pizza-race"), templateId: "x" }),
    ],
    [
      "a compact recipe that also has schemaVersion",
      () => ({ ...compactOf("cat-pizza-race"), schemaVersion: 1 }),
    ],
  ];

  for (const [name, make] of HOSTILE) {
    it(`returns bad_compose and never throws for ${name}`, () => {
      const input = make();
      let result: ReturnType<typeof expand> | undefined;
      expect(() => {
        result = expand(input);
      }).not.toThrow();
      expect(result?.ok).toBe(false);
      if (result === undefined || result.ok) return;
      expect(result.error.length).toBeGreaterThan(0);
      expect(result.error.map((e) => e.code)).toContain("bad_compose");
      for (const e of result.error) expect(Array.isArray(e.path)).toBe(true);
    });
  }

  it("does not pollute Object.prototype through a __proto__ key", () => {
    expand(JSON.parse('{"__proto__":{"polluted":true},"art":[],"sounds":[]}'));
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("returns bad_compose when reading the input throws", () => {
    const compact = compactOf("cat-pizza-race");
    Object.defineProperty(compact, "world", {
      enumerable: true,
      get() {
        throw new Error("boom");
      },
    });
    let result: ReturnType<typeof expand> | undefined;
    expect(() => {
      result = expand(compact);
    }).not.toThrow();
    expect(result?.ok).toBe(false);
    if (result === undefined || result.ok) return;
    expect(result.error.map((e) => e.code)).toContain("bad_compose");
  });

  it("returns reserved_id for an art id shaped like an expanded tile id", () => {
    for (const reserved of ["t001", "t000", "t999", "t0000", "t9999"]) {
      const compact = compactOf("cat-pizza-race");
      compact.art[0].id = reserved;
      expect(codesOf(compact)).toContain("reserved_id");
    }
  });

  it("does not treat other art ids as reserved", () => {
    const compact = compactOf("cat-pizza-race");
    compact.art[0].id = "t_art";
    expect(expand(compact).ok).toBe(true);
  });

  it("returns unknown_asset_id with the id as detail for an unknown sprite", () => {
    const compact = compactOf("cat-pizza-race");
    compact.art[0].sprite = "qqq.zzz";
    const result = expand(compact);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const miss = result.error.find((e) => e.code === "unknown_asset_id");
    expect(miss?.detail).toBe("qqq.zzz");
  });

  it("clips the detail of an unknown id to 40 characters", () => {
    const compact = compactOf("cat-pizza-race");
    const long = `lib.${"x".repeat(96)}`;
    compact.art[0].sprite = long;
    const result = expand(compact);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const miss = result.error.find((e) => e.code === "unknown_asset_id");
    expect(miss?.detail).toBe(long.slice(0, 40));
    expect(miss?.detail).toHaveLength(40);
  });

  it("returns unknown_asset_id for an unknown legend tile", () => {
    const compact = compactOf("cat-pizza-race");
    compact.levels[0].legend[0].tile = "qqq.zzz";
    expect(codesOf(compact)).toContain("unknown_asset_id");
  });

  it("returns unknown_asset_id for an unknown solid tile", () => {
    const compact = compactOf("cat-pizza-race");
    compact.levels[0].solidTiles = ["qqq.zzz"];
    expect(codesOf(compact)).toContain("unknown_asset_id");
  });

  it("returns unknown_asset_id for an unknown sound preset", () => {
    const compact = compactOf("cat-pizza-race");
    compact.sounds = [{ id: "ding", preset: "not_a_preset" }];
    expect(codesOf(compact)).toContain("unknown_asset_id");
  });

  it("collects every bad id in one result so one retry can fix them", () => {
    const compact = compactOf("cat-pizza-race");
    compact.art[0].sprite = "qqq.one";
    compact.art[1].sprite = "qqq.two";
    compact.levels[0].legend[0].tile = "qqq.three";
    const result = expand(compact);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.filter((e) => e.code === "unknown_asset_id")).toHaveLength(3);
  });

  it("reports a reserved id and an unknown id together", () => {
    const compact = compactOf("cat-pizza-race");
    compact.art[0].id = "t001";
    compact.art[1].sprite = "qqq.one";
    const codes = codesOf(compact);
    expect(codes).toContain("reserved_id");
    expect(codes).toContain("unknown_asset_id");
  });
});

describe("expandCompose purity (requirement 3.10)", () => {
  it("does not change its input, even when the input is deep-frozen", () => {
    const compact = compactOf("haunted-forest-runner");
    const before = JSON.stringify(compact);
    const frozen = deepFreeze(structuredClone(compact));
    expect(() => expand(frozen)).not.toThrow();
    expect(JSON.stringify(frozen)).toBe(before);
    expect(expand(frozen).ok).toBe(true);
  });

  it("does not change the library", () => {
    const tiles = JSON.stringify([...LIBRARY.tiles.entries()]);
    const sprites = JSON.stringify([...LIBRARY.sprites.entries()]);
    const order = JSON.stringify(LIBRARY.tileOrder);
    expand(compactOf("haunted-forest-runner"));
    expand({ bad: true });
    expect(JSON.stringify([...LIBRARY.tiles.entries()])).toBe(tiles);
    expect(JSON.stringify([...LIBRARY.sprites.entries()])).toBe(sprites);
    expect(JSON.stringify(LIBRARY.tileOrder)).toBe(order);
  });

  it("returns equal output for two calls on equal input", () => {
    const a = expand(compactOf("crypt-crawler"));
    const b = expand(compactOf("crypt-crawler"));
    expect(a).toEqual(b);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("returns equal error output for two calls on the same bad input", () => {
    const make = () => {
      const compact = compactOf("cat-pizza-race");
      compact.art[0].sprite = "qqq.one";
      return compact;
    };
    expect(expand(make())).toEqual(expand(make()));
  });

  it("returns a recipe that shares no object with the input", () => {
    const compact = compactOf("cat-pizza-race");
    const recipe = expanded(compact);
    recipe.world.gravity = 12345;
    expect(compact.world.gravity).not.toBe(12345);
  });
});

// ----- compactJsonSchema (design C4) -----

type Json = Loose;
const at = (root: unknown, ...path: (string | number)[]): Any => {
  let node: Any = root;
  for (const key of path) node = node?.[key];
  return node;
};
const sorted = (list: readonly string[]): string[] => [...list].sort();

describe("compactJsonSchema", () => {
  const before = JSON.stringify(recipeJsonSchema);
  const schema = compactJsonSchema(LIBRARY) as Json;
  const recipe = at(schema, "properties", "recipe") as Json;

  it("runs on the real recipe JSON Schema without throwing", () => {
    expect(() => compactJsonSchema(LIBRARY)).not.toThrow();
  });

  it("is the compose op variant with a type constant and a recipe", () => {
    expect(schema.type).toBe("object");
    expect(schema.additionalProperties).toBe(false);
    expect(sorted(schema.required)).toEqual(["recipe", "type"]);
    expect(at(schema, "properties", "type", "const")).toBe("compose");
  });

  it("drops the fields the expander fills in", () => {
    for (const key of [
      "schemaVersion",
      "engine",
      "engineVersion",
      "templateId",
      "assets",
      "artSlots",
      "audioSlots",
    ]) {
      expect(Object.hasOwn(recipe.properties, key)).toBe(false);
      expect(recipe.required).not.toContain(key);
    }
  });

  it("makes title and skin.labelStyle optional", () => {
    expect(Object.hasOwn(recipe.properties, "title")).toBe(true);
    expect(recipe.required).not.toContain("title");
    expect(Object.hasOwn(recipe.properties.skin.properties, "labelStyle")).toBe(true);
    expect(recipe.properties.skin.required).not.toContain("labelStyle");
    expect(recipe.properties.skin.required).toContain("palette");
  });

  it("requires art and sounds, and keeps the other recipe fields", () => {
    expect(recipe.required).toContain("art");
    expect(recipe.required).toContain("sounds");
    for (const key of ["world", "player", "levels", "rules", "entityDefs", "skin"]) {
      expect(Object.hasOwn(recipe.properties, key)).toBe(true);
    }
  });

  it("limits legend and solid tiles to the library level tile ids", () => {
    const ids = sorted(LIBRARY.levelTiles.map((entry) => entry.id));
    const level = recipe.properties.levels.items.properties;
    expect(sorted(at(level, "legend", "items", "properties", "tile", "enum"))).toEqual(ids);
    expect(sorted(at(level, "solidTiles", "items", "enum"))).toEqual(ids);
  });

  it("limits art sprites to library sprite ids and sound presets to the SFX presets", () => {
    const art = at(recipe, "properties", "art", "items", "properties");
    expect(sorted(art.sprite.enum)).toEqual(sorted([...LIBRARY.sprites.keys()]));
    expect(Object.hasOwn(art, "id")).toBe(true);
    const sounds = at(recipe, "properties", "sounds", "items", "properties");
    expect(sorted(sounds.preset.enum)).toEqual(sorted(SFX_PRESET_IDS));
    expect(Object.hasOwn(sounds, "id")).toBe(true);
  });

  it("does not change the recipe JSON Schema it reads", () => {
    expect(JSON.stringify(recipeJsonSchema)).toBe(before);
  });

  it("gives equal output for equal input", () => {
    expect(compactJsonSchema(LIBRARY)).toEqual(compactJsonSchema(LIBRARY));
  });
});

// ----- replyJsonSchema (design C3, requirements 4.2, 4.3) -----

const variantTypes = (schema: unknown): string[] =>
  (at(schema, "properties", "ops", "items", "oneOf") as Json[]).map((v) =>
    at(v, "properties", "type", "const"),
  );

describe("replyJsonSchema", () => {
  it("offers set, add, and remove at level 1", () => {
    expect(sorted(variantTypes(replyJsonSchema(1, LIBRARY)))).toEqual([
      "add",
      "remove",
      "set",
      "swap_art",
    ]);
  });

  it("adds switch_template at level 2", () => {
    expect(sorted(variantTypes(replyJsonSchema(2, LIBRARY)))).toEqual([
      "add",
      "remove",
      "set",
      "swap_art",
      "switch_template",
    ]);
  });

  it("adds the compose variant at level 3", () => {
    expect(sorted(variantTypes(replyJsonSchema(3, LIBRARY)))).toEqual([
      "add",
      "compose",
      "remove",
      "set",
      "swap_art",
      "switch_template",
    ]);
  });

  it("never offers the full-recipe compose variant, only the compact one", () => {
    for (const level of [1, 2, 3] as const) {
      const variants = at(
        replyJsonSchema(level, LIBRARY),
        "properties",
        "ops",
        "items",
        "oneOf",
      ) as Json[];
      for (const variant of variants) {
        if (at(variant, "properties", "type", "const") !== "compose") continue;
        const recipe = at(variant, "properties", "recipe");
        expect(Object.hasOwn(recipe.properties, "assets")).toBe(false);
        expect(Object.hasOwn(recipe.properties, "artSlots")).toBe(false);
        expect(Object.hasOwn(recipe.properties, "schemaVersion")).toBe(false);
        expect(Object.hasOwn(recipe.properties, "art")).toBe(true);
      }
    }
  });

  it("keeps the reply envelope fields", () => {
    for (const level of [1, 2, 3] as const) {
      const schema = replyJsonSchema(level, LIBRARY) as Json;
      for (const key of ["level", "ops", "say", "refusal"]) {
        expect(Object.hasOwn(schema.properties, key)).toBe(true);
      }
    }
  });

  it("is larger at level 3 than at levels 1 and 2", () => {
    const size = (level: 1 | 2 | 3): number =>
      JSON.stringify(replyJsonSchema(level, LIBRARY)).length;
    expect(size(1)).toBeLessThan(size(2));
    expect(size(2)).toBeLessThan(size(3));
  });

  it("gives equal output on repeated calls", () => {
    for (const level of [1, 2, 3] as const) {
      expect(replyJsonSchema(level, LIBRARY)).toEqual(replyJsonSchema(level, LIBRARY));
    }
  });
});
