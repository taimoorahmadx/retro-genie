// Pins the Arcade vocabulary lists, the one-row support matrix, and the compatibility tables
// (D-61, D-72). Content and order follow console-spec.md and the design section
// "Vocabulary and compatibility tables".
// Spec: game-schema-and-template-system, task 2.3. Requirements 1.1 to 1.7, 1.9.
import { PALETTES, SFX_PRESETS } from "@retrogenie/console";
import { describe, expect, expectTypeOf, it } from "vitest";
import * as schemaIndex from "./index";
import type {
  Ability,
  Action,
  Behavior,
  Condition,
  ControlStyle,
  EngineId,
  EntityKind,
  LabelStyleId,
  LoseGoal,
  PaletteId,
  Role,
  SfxPresetId,
  SupportEntry,
  Trigger,
  WinGoal,
} from "./vocabulary";
import {
  ABILITIES,
  ACTIONS,
  BEHAVIORS,
  CONDITIONS,
  CONTROL_ABILITIES,
  CONTROL_STYLES,
  deepFreeze,
  ENGINE_IDS,
  ENTITY_KINDS,
  KIND_BEHAVIORS,
  KIND_ROLES,
  LABEL_STYLE_IDS,
  LOSE_GOALS,
  PALETTE_IDS,
  ROLES,
  SFX_PRESET_IDS,
  SUPPORT_MATRIX,
  TRIGGERS,
  WIN_GOALS,
} from "./vocabulary";

const EXPECTED_LISTS = {
  ENGINE_IDS: ["arcade"],
  CONTROL_STYLES: ["platform", "four_way", "flap", "auto_run"],
  ABILITIES: ["jump", "double_jump", "dash", "phase", "shoot"],
  ENTITY_KINDS: ["enemy", "coin", "door", "key", "ghost", "wall", "projectile", "item"],
  ROLES: ["hazard", "collectible", "solid", "neutral"],
  BEHAVIORS: ["drift", "patrol", "wander", "seek", "flee", "bounce", "shoot", "lifetime"],
  TRIGGERS: [
    "game_start",
    "button_pressed",
    "touch",
    "timer",
    "health_zero",
    "counter_reached",
    "area_entered",
    "all_collected",
    "entity_destroyed",
  ],
  CONDITIONS: ["flag_is", "has_item"],
  ACTIONS: [
    "add_counter",
    "set_counter",
    "change_health",
    "spawn",
    "destroy",
    "set_velocity",
    "teleport",
    "play_sound",
    "show_text",
    "set_flag",
    "change_level",
    "set_gravity",
    "toggle_ability",
    "screen_shake",
    "win",
    "lose",
  ],
  WIN_GOALS: ["collect_all", "reach_exit", "survive", "reach_counter"],
  LOSE_GOALS: ["health_zero", "timer_out", "reach_counter"],
  LABEL_STYLE_IDS: [
    "haunted_manor",
    "pumpkin_patch",
    "crypt_stone",
    "moonlit_forest",
    "candle_glow",
    "plain_cart",
  ],
} as const;

const ACTUAL_LISTS: Record<keyof typeof EXPECTED_LISTS, readonly string[]> = {
  ENGINE_IDS,
  CONTROL_STYLES,
  ABILITIES,
  ENTITY_KINDS,
  ROLES,
  BEHAVIORS,
  TRIGGERS,
  CONDITIONS,
  ACTIONS,
  WIN_GOALS,
  LOSE_GOALS,
  LABEL_STYLE_IDS,
};

const ALL_LISTS: Record<string, readonly string[]> = {
  ...ACTUAL_LISTS,
  PALETTE_IDS,
  SFX_PRESET_IDS,
};

const SNAKE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

function sorted(list: readonly string[]): string[] {
  return [...list].sort();
}

function unique(list: readonly string[]): string[] {
  return [...new Set(list)];
}

// Matrix categories and the list each one draws from. `goals` is the win goals then the lose
// goals with `reach_counter` counted once, because no id may appear twice in one category (R1.5).
const GOAL_IDS = unique([...EXPECTED_LISTS.WIN_GOALS, ...EXPECTED_LISTS.LOSE_GOALS]);
const CATEGORY_TO_LIST = {
  controlStyles: CONTROL_STYLES,
  abilities: ABILITIES,
  entityKinds: ENTITY_KINDS,
  roles: ROLES,
  behaviors: BEHAVIORS,
  triggers: TRIGGERS,
  conditions: CONDITIONS,
  actions: ACTIONS,
  goals: GOAL_IDS,
} as const;

type Category = keyof typeof CATEGORY_TO_LIST;
const CATEGORIES = Object.keys(CATEGORY_TO_LIST) as Category[];

function arcadeRow(): SupportEntry {
  const entry = (SUPPORT_MATRIX as Readonly<Record<string, SupportEntry | undefined>>).arcade;
  if (entry === undefined) throw new Error("no support matrix row for engine arcade");
  return entry;
}

function entryOf(engine: string): SupportEntry {
  const entry = (SUPPORT_MATRIX as Readonly<Record<string, SupportEntry | undefined>>)[engine];
  if (entry === undefined) throw new Error(`no support matrix row for engine ${engine}`);
  return entry;
}

// The compatibility tables as the design fixes them (R1.7).
const ALL_BEHAVIORS = [...EXPECTED_LISTS.BEHAVIORS];
const EXPECTED_KIND_ROLES: Record<string, string[]> = {
  enemy: ["hazard", "neutral"],
  ghost: ["hazard", "neutral"],
  projectile: ["hazard", "neutral"],
  coin: ["collectible", "neutral"],
  item: ["collectible", "neutral"],
  key: ["collectible", "neutral"],
  door: ["solid"],
  wall: ["solid"],
};
const EXPECTED_CONTROL_ABILITIES: Record<string, string[]> = {
  platform: ["jump", "double_jump", "dash", "phase", "shoot"],
  auto_run: ["jump", "double_jump", "dash", "phase", "shoot"],
  flap: ["dash", "phase", "shoot"],
  four_way: ["dash", "phase", "shoot"],
};
const EXPECTED_KIND_BEHAVIORS: Record<string, string[]> = {
  enemy: ALL_BEHAVIORS,
  ghost: ALL_BEHAVIORS,
  coin: ALL_BEHAVIORS,
  item: ALL_BEHAVIORS,
  key: ALL_BEHAVIORS,
  projectile: ["lifetime"],
  door: [],
  wall: [],
};

const TABLES: Record<
  string,
  {
    table: Readonly<Record<string, readonly string[]>>;
    keys: readonly string[];
    values: readonly string[];
    expected: Record<string, string[]>;
  }
> = {
  KIND_ROLES: {
    table: KIND_ROLES,
    keys: ENTITY_KINDS,
    values: ROLES,
    expected: EXPECTED_KIND_ROLES,
  },
  CONTROL_ABILITIES: {
    table: CONTROL_ABILITIES,
    keys: CONTROL_STYLES,
    values: ABILITIES,
    expected: EXPECTED_CONTROL_ABILITIES,
  },
  KIND_BEHAVIORS: {
    table: KIND_BEHAVIORS,
    keys: ENTITY_KINDS,
    values: BEHAVIORS,
    expected: EXPECTED_KIND_BEHAVIORS,
  },
};

describe("vocabulary lists (R1.1, R1.2)", () => {
  for (const name of Object.keys(EXPECTED_LISTS) as (keyof typeof EXPECTED_LISTS)[]) {
    it(`${name} holds the expected ids in console-spec order`, () => {
      expect([...ACTUAL_LISTS[name]]).toEqual([...EXPECTED_LISTS[name]]);
    });
  }

  it("has the expected list sizes", () => {
    expect(ENGINE_IDS.length).toBe(1);
    expect(CONTROL_STYLES.length).toBe(4);
    expect(ABILITIES.length).toBe(5);
    expect(ENTITY_KINDS.length).toBe(8);
    expect(ROLES.length).toBe(4);
    expect(BEHAVIORS.length).toBe(8);
    expect(TRIGGERS.length).toBe(9);
    expect(CONDITIONS.length).toBe(2);
    expect(ACTIONS.length).toBe(16);
    expect(WIN_GOALS.length).toBe(4);
    expect(LOSE_GOALS.length).toBe(3);
    expect(LABEL_STYLE_IDS.length).toBe(6);
  });

  it("has no duplicate ids inside any list", () => {
    for (const [name, list] of Object.entries(ALL_LISTS)) {
      expect(new Set(list).size, `${name} has a duplicate id`).toBe(list.length);
    }
  });

  it("uses snake_case ids everywhere", () => {
    for (const [name, list] of Object.entries(ALL_LISTS)) {
      for (const id of list) {
        expect(id, `${name} id ${id} is not snake_case`).toMatch(SNAKE);
      }
    }
  });

  it("keeps win and lose goal ids apart from the win and lose actions", () => {
    for (const goal of [...WIN_GOALS, ...LOSE_GOALS]) {
      expect(["win", "lose"], `goal id ${goal} duplicates an action id`).not.toContain(goal);
    }
  });

  it("uses reach_counter as the only goal id shared by the win and the lose list", () => {
    const shared = WIN_GOALS.filter((id) => (LOSE_GOALS as readonly string[]).includes(id));
    expect(shared).toEqual(["reach_counter"]);
  });
});

describe("PALETTE_IDS and SFX_PRESET_IDS (read from the console)", () => {
  it("PALETTE_IDS equals the console palette ids in console order", () => {
    expect([...PALETTE_IDS]).toEqual(PALETTES.map((p) => p.id));
    expect([...PALETTE_IDS]).toEqual([
      "graveyard_green",
      "haunted_purple",
      "pumpkin_dusk",
      "bone_white",
      "swamp_green",
      "lava_red",
      "snow_white",
      "deep_space",
      "ocean_blue",
      "candy_pink",
      "desert_gold",
      "mystic_purple",
    ]);
  });

  it("SFX_PRESET_IDS equals the console sound effect preset ids in console order", () => {
    expect([...SFX_PRESET_IDS]).toEqual(SFX_PRESETS.map((p) => p.id));
    expect([...SFX_PRESET_IDS]).toEqual([
      "pickup_coin",
      "jump",
      "laser",
      "explosion",
      "hit",
      "power_up",
      "blip",
    ]);
  });
});

describe("derived types", () => {
  it("are the union of the list members", () => {
    expectTypeOf<EngineId>().toEqualTypeOf<(typeof ENGINE_IDS)[number]>();
    expectTypeOf<ControlStyle>().toEqualTypeOf<(typeof CONTROL_STYLES)[number]>();
    expectTypeOf<Ability>().toEqualTypeOf<(typeof ABILITIES)[number]>();
    expectTypeOf<EntityKind>().toEqualTypeOf<(typeof ENTITY_KINDS)[number]>();
    expectTypeOf<Role>().toEqualTypeOf<(typeof ROLES)[number]>();
    expectTypeOf<Behavior>().toEqualTypeOf<(typeof BEHAVIORS)[number]>();
    expectTypeOf<Trigger>().toEqualTypeOf<(typeof TRIGGERS)[number]>();
    expectTypeOf<Condition>().toEqualTypeOf<(typeof CONDITIONS)[number]>();
    expectTypeOf<Action>().toEqualTypeOf<(typeof ACTIONS)[number]>();
    expectTypeOf<WinGoal>().toEqualTypeOf<(typeof WIN_GOALS)[number]>();
    expectTypeOf<LoseGoal>().toEqualTypeOf<(typeof LOSE_GOALS)[number]>();
    expectTypeOf<LabelStyleId>().toEqualTypeOf<(typeof LABEL_STYLE_IDS)[number]>();
    expectTypeOf<PaletteId>().toEqualTypeOf<(typeof PALETTE_IDS)[number]>();
  });

  it("narrow the literal ids", () => {
    expectTypeOf<"arcade">().toExtend<EngineId>();
    expectTypeOf<"platformer">().not.toExtend<EngineId>();
    expectTypeOf<"flap">().toExtend<ControlStyle>();
    expectTypeOf<"jump">().toExtend<Ability>();
    expectTypeOf<"phase">().toExtend<Ability>();
    expectTypeOf<"walk_4way">().not.toExtend<Ability>();
    expectTypeOf<"hazard">().toExtend<Role>();
    expectTypeOf<"seek">().toExtend<Behavior>();
    expectTypeOf<"counter_reached">().toExtend<Trigger>();
    expectTypeOf<"turn_start">().not.toExtend<Trigger>();
    expectTypeOf<"reach_counter">().toExtend<WinGoal>();
    expectTypeOf<"reach_counter">().toExtend<LoseGoal>();
    expectTypeOf<"timer_out">().toExtend<LoseGoal>();
  });

  it("SfxPresetId is a string alias", () => {
    expectTypeOf<SfxPresetId>().toEqualTypeOf<string>();
  });

  it("SUPPORT_MATRIX is a read-only record keyed by engine id", () => {
    expectTypeOf(SUPPORT_MATRIX).toExtend<Readonly<Record<EngineId, SupportEntry>>>();
    expectTypeOf<SupportEntry["controlStyles"]>().toExtend<readonly ControlStyle[]>();
    expectTypeOf<SupportEntry["abilities"]>().toExtend<readonly Ability[]>();
    expectTypeOf<SupportEntry["entityKinds"]>().toExtend<readonly EntityKind[]>();
    expectTypeOf<SupportEntry["roles"]>().toExtend<readonly Role[]>();
    expectTypeOf<SupportEntry["behaviors"]>().toExtend<readonly Behavior[]>();
    expectTypeOf<SupportEntry["triggers"]>().toExtend<readonly Trigger[]>();
    expectTypeOf<SupportEntry["conditions"]>().toExtend<readonly Condition[]>();
    expectTypeOf<SupportEntry["actions"]>().toExtend<readonly Action[]>();
    expectTypeOf<SupportEntry["goals"]>().toExtend<readonly (WinGoal | LoseGoal)[]>();
  });

  it("the compatibility tables are read-only records over the lists", () => {
    expectTypeOf(KIND_ROLES).toExtend<Readonly<Record<EntityKind, readonly Role[]>>>();
    expectTypeOf(CONTROL_ABILITIES).toExtend<Readonly<Record<ControlStyle, readonly Ability[]>>>();
    expectTypeOf(KIND_BEHAVIORS).toExtend<Readonly<Record<EntityKind, readonly Behavior[]>>>();
  });
});

describe("frozen lists, matrix, and tables (R1.4)", () => {
  it("every exported list is frozen", () => {
    for (const [name, list] of Object.entries(ALL_LISTS)) {
      expect(Object.isFrozen(list), `${name} is not frozen`).toBe(true);
    }
  });

  it("writes to a list throw in strict mode and leave it unchanged", () => {
    for (const [name, list] of Object.entries(ALL_LISTS)) {
      const copy = [...list];
      const target = list as unknown as string[];
      expect(() => target.push("extra"), `${name}.push`).toThrow(TypeError);
      expect(() => target.pop(), `${name}.pop`).toThrow(TypeError);
      expect(() => {
        target[0] = "changed";
      }, `${name}[0] =`).toThrow(TypeError);
      expect(() => {
        target.length = 0;
      }, `${name}.length =`).toThrow(TypeError);
      expect([...list], `${name} changed`).toEqual(copy);
    }
  });

  it("the matrix object is frozen and rejects a new, replaced, or deleted engine row", () => {
    const matrix = SUPPORT_MATRIX as unknown as Record<string, unknown>;
    expect(Object.isFrozen(SUPPORT_MATRIX)).toBe(true);
    expect(() => {
      matrix.extra_engine = {};
    }).toThrow(TypeError);
    expect(() => {
      matrix.arcade = {};
    }).toThrow(TypeError);
    expect(() => {
      delete matrix.arcade;
    }).toThrow(TypeError);
    expect(Object.keys(SUPPORT_MATRIX)).toHaveLength(1);
  });

  it("each matrix row is frozen (one level down)", () => {
    for (const engine of ENGINE_IDS) {
      const entry = entryOf(engine);
      expect(Object.isFrozen(entry), `${engine} row`).toBe(true);
      const mutable = entry as unknown as Record<string, unknown>;
      expect(() => {
        mutable.abilities = [];
      }, `${engine} replace abilities`).toThrow(TypeError);
      expect(() => {
        mutable.extra = [];
      }, `${engine} add category`).toThrow(TypeError);
    }
  });

  it("each matrix array is frozen (two levels down) and writes throw", () => {
    for (const engine of ENGINE_IDS) {
      const entry = entryOf(engine);
      for (const category of CATEGORIES) {
        const list = entry[category] as readonly string[];
        const before = [...list];
        const target = list as unknown as string[];
        expect(Object.isFrozen(list), `${engine}.${category} not frozen`).toBe(true);
        expect(() => target.push("extra"), `${engine}.${category}.push`).toThrow(TypeError);
        expect(() => {
          target.length = 0;
        }, `${engine}.${category}.length =`).toThrow(TypeError);
        if (before.length > 0) {
          expect(() => {
            target[0] = "changed";
          }, `${engine}.${category}[0] =`).toThrow(TypeError);
        }
        expect([...list], `${engine}.${category} changed`).toEqual(before);
      }
    }
  });

  for (const [name, { table, keys }] of Object.entries(TABLES)) {
    it(`${name}: the table and each entry are frozen, and writes throw without changing it`, () => {
      const snapshot = structuredClone(table);
      const mutable = table as unknown as Record<string, unknown>;
      expect(Object.isFrozen(table), `${name} not frozen`).toBe(true);
      expect(() => {
        mutable.extra_key = [];
      }, `${name} add key`).toThrow(TypeError);
      expect(() => {
        delete mutable[keys[0] ?? ""];
      }, `${name} delete key`).toThrow(TypeError);
      for (const key of keys) {
        const entry = table[key] as readonly string[];
        const target = entry as unknown as string[];
        expect(Object.isFrozen(entry), `${name}.${key} not frozen`).toBe(true);
        expect(() => {
          mutable[key] = [];
        }, `${name}.${key} replace`).toThrow(TypeError);
        expect(() => target.push("extra"), `${name}.${key}.push`).toThrow(TypeError);
        expect(() => {
          target.length = 0;
        }, `${name}.${key}.length =`).toThrow(TypeError);
        if (entry.length > 0) {
          expect(() => {
            target[0] = "changed";
          }, `${name}.${key}[0] =`).toThrow(TypeError);
        }
      }
      expect(table, `${name} changed`).toEqual(snapshot);
    });
  }
});

describe("deepFreeze", () => {
  it("freezes nested objects and arrays and returns the same value", () => {
    const input = { a: { b: [1, { c: 2 }] }, d: ["x"] };
    const result = deepFreeze(input);
    expect(result).toBe(input);
    expect(Object.isFrozen(input)).toBe(true);
    expect(Object.isFrozen(input.a)).toBe(true);
    expect(Object.isFrozen(input.a.b)).toBe(true);
    expect(Object.isFrozen(input.a.b[1])).toBe(true);
    expect(Object.isFrozen(input.d)).toBe(true);
    expect(() => {
      (input.a.b[1] as { c: number }).c = 3;
    }).toThrow(TypeError);
  });

  it("accepts an already frozen value", () => {
    const input = Object.freeze({ a: Object.freeze([1, 2]) });
    expect(() => deepFreeze(input)).not.toThrow();
  });
});

describe("SUPPORT_MATRIX shape (R1.5)", () => {
  it("has exactly one row per engine id, keyed by engine id", () => {
    expect(sorted(Object.keys(SUPPORT_MATRIX))).toEqual(sorted(ENGINE_IDS));
    expect(Object.keys(SUPPORT_MATRIX)).toEqual(["arcade"]);
  });

  it("gives every row the nine always-present array categories and nothing else", () => {
    for (const engine of ENGINE_IDS) {
      const entry = entryOf(engine);
      expect(sorted(Object.keys(entry)), `${engine} keys`).toEqual(sorted(CATEGORIES));
      for (const category of CATEGORIES) {
        expect(Array.isArray(entry[category]), `${engine}.${category} is not an array`).toBe(true);
      }
    }
  });

  it("every id in a row is a member of the matching vocabulary list", () => {
    for (const engine of ENGINE_IDS) {
      const entry = entryOf(engine);
      for (const category of CATEGORIES) {
        for (const id of entry[category] as readonly string[]) {
          expect(
            CATEGORY_TO_LIST[category] as readonly string[],
            `${engine}.${category} holds unknown id ${id}`,
          ).toContain(id);
        }
      }
    }
  });

  it("no id appears twice in the same category of one row", () => {
    for (const engine of ENGINE_IDS) {
      const entry = entryOf(engine);
      for (const category of CATEGORIES) {
        const list = entry[category] as readonly string[];
        expect(new Set(list).size, `${engine}.${category} has a duplicate id`).toBe(list.length);
      }
    }
  });
});

describe("SUPPORT_MATRIX arcade row lists every id of every list (R1.5, R1.6)", () => {
  for (const category of CATEGORIES) {
    it(`arcade.${category} holds every id of its list`, () => {
      expect(sorted(arcadeRow()[category] as readonly string[])).toEqual(
        sorted(CATEGORY_TO_LIST[category] as readonly string[]),
      );
    });
  }

  it("arcade.goals holds every win goal id and every lose goal id", () => {
    const goals = arcadeRow().goals as readonly string[];
    for (const id of [...WIN_GOALS, ...LOSE_GOALS]) {
      expect(goals, `goal id ${id} is missing`).toContain(id);
    }
  });

  it("every vocabulary id appears under at least one engine", () => {
    for (const category of CATEGORIES) {
      for (const id of CATEGORY_TO_LIST[category]) {
        const engines = ENGINE_IDS.filter((engine) =>
          (entryOf(engine)[category] as readonly string[]).includes(id),
        );
        expect(engines, `${category} id ${id} is accepted by no engine`).not.toEqual([]);
      }
    }
  });
});

describe("compatibility tables (R1.7)", () => {
  for (const [name, { table, keys, values, expected }] of Object.entries(TABLES)) {
    it(`${name} has one entry per key id and no other key`, () => {
      expect(sorted(Object.keys(table))).toEqual(sorted(keys));
    });

    it(`${name} holds only ids of its value list, with no duplicates`, () => {
      for (const key of keys) {
        const entry = table[key] as readonly string[];
        expect(entry, `${name}.${key} is missing`).toBeDefined();
        expect(new Set(entry).size, `${name}.${key} has a duplicate id`).toBe(entry.length);
        for (const id of entry) {
          expect(values, `${name}.${key} holds unknown id ${id}`).toContain(id);
        }
      }
    });

    for (const key of Object.keys(expected)) {
      it(`${name}.${key} holds the ids the design fixes`, () => {
        expect(sorted((table[key] ?? []) as readonly string[])).toEqual(
          sorted(expected[key] as string[]),
        );
      });
    }
  }

  it("every entity kind has a KIND_ROLES entry and a KIND_BEHAVIORS entry", () => {
    for (const kind of ENTITY_KINDS) {
      expect(Array.isArray(KIND_ROLES[kind]), `KIND_ROLES.${kind}`).toBe(true);
      expect(Array.isArray(KIND_BEHAVIORS[kind]), `KIND_BEHAVIORS.${kind}`).toBe(true);
    }
  });

  it("every control style has a CONTROL_ABILITIES entry", () => {
    for (const style of CONTROL_STYLES) {
      expect(Array.isArray(CONTROL_ABILITIES[style]), `CONTROL_ABILITIES.${style}`).toBe(true);
    }
  });

  it("every entity kind can take at least one role", () => {
    for (const kind of ENTITY_KINDS) {
      expect(KIND_ROLES[kind].length, `${kind} has no role`).toBeGreaterThan(0);
    }
  });

  it("only platform and auto_run allow jump and double_jump", () => {
    for (const style of CONTROL_STYLES) {
      const abilities = CONTROL_ABILITIES[style] as readonly string[];
      const jumps = style === "platform" || style === "auto_run";
      expect(abilities.includes("jump"), `${style} jump`).toBe(jumps);
      expect(abilities.includes("double_jump"), `${style} double_jump`).toBe(jumps);
    }
  });

  it("doors and walls take no behavior, and projectiles take only lifetime", () => {
    expect([...KIND_BEHAVIORS.door]).toEqual([]);
    expect([...KIND_BEHAVIORS.wall]).toEqual([]);
    expect([...KIND_BEHAVIORS.projectile]).toEqual(["lifetime"]);
  });
});

describe("index re-export (R1.3)", () => {
  it("re-exports the vocabulary, the matrix, and the tables from the package index", () => {
    expect(schemaIndex.ENGINE_IDS).toBe(ENGINE_IDS);
    expect(schemaIndex.CONTROL_STYLES).toBe(CONTROL_STYLES);
    expect(schemaIndex.ABILITIES).toBe(ABILITIES);
    expect(schemaIndex.ENTITY_KINDS).toBe(ENTITY_KINDS);
    expect(schemaIndex.ROLES).toBe(ROLES);
    expect(schemaIndex.BEHAVIORS).toBe(BEHAVIORS);
    expect(schemaIndex.TRIGGERS).toBe(TRIGGERS);
    expect(schemaIndex.CONDITIONS).toBe(CONDITIONS);
    expect(schemaIndex.ACTIONS).toBe(ACTIONS);
    expect(schemaIndex.WIN_GOALS).toBe(WIN_GOALS);
    expect(schemaIndex.LOSE_GOALS).toBe(LOSE_GOALS);
    expect(schemaIndex.LABEL_STYLE_IDS).toBe(LABEL_STYLE_IDS);
    expect(schemaIndex.PALETTE_IDS).toBe(PALETTE_IDS);
    expect(schemaIndex.SFX_PRESET_IDS).toBe(SFX_PRESET_IDS);
    expect(schemaIndex.SUPPORT_MATRIX).toBe(SUPPORT_MATRIX);
    expect(schemaIndex.KIND_ROLES).toBe(KIND_ROLES);
    expect(schemaIndex.CONTROL_ABILITIES).toBe(CONTROL_ABILITIES);
    expect(schemaIndex.KIND_BEHAVIORS).toBe(KIND_BEHAVIORS);
  });
});
