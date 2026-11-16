// Pins the vocabulary lists and the support matrix (D-61). Content and order follow
// console-spec.md and the design table "Vocabulary and support matrix".
// Spec: game-schema-and-template-system, task 2.1. Requirements 1.1 to 1.6, 1.9, 1.10.
import { PALETTES, SFX_PRESETS } from "@retrogenie/console";
import { describe, expect, expectTypeOf, it } from "vitest";
import * as schemaIndex from "./index";
import type {
  Ability,
  Action,
  Condition,
  EngineId,
  EntityKind,
  LabelStyleId,
  LoseGoal,
  PaletteId,
  SfxPresetId,
  SupportEntry,
  Trigger,
  WinGoal,
} from "./vocabulary";
import {
  ABILITIES,
  ACTIONS,
  CONDITIONS,
  deepFreeze,
  ENGINE_IDS,
  ENTITY_KINDS,
  LABEL_STYLE_IDS,
  LOSE_GOALS,
  PALETTE_IDS,
  SFX_PRESET_IDS,
  SUPPORT_MATRIX,
  TRIGGERS,
  WIN_GOALS,
} from "./vocabulary";

const EXPECTED_LISTS = {
  ENGINE_IDS: ["platformer", "top_down", "catcher_runner", "battle"],
  ABILITIES: ["jump", "double_jump", "walk_4way", "flap", "auto_run"],
  ENTITY_KINDS: ["enemy", "coin", "door", "key", "ghost", "wall", "projectile", "item"],
  TRIGGERS: [
    "game_start",
    "button_pressed",
    "touch",
    "timer",
    "health_zero",
    "score_reached",
    "area_entered",
    "all_collected",
    "entity_destroyed",
    "turn_start",
  ],
  CONDITIONS: ["flag_is", "has_item"],
  ACTIONS: [
    "add_score",
    "set_score",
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
  WIN_GOALS: ["collect_all", "reach_exit", "survive", "reach_score"],
  LOSE_GOALS: ["health_zero", "timer_out"],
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
  ABILITIES,
  ENTITY_KINDS,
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

function without(list: readonly string[], ...removed: string[]): string[] {
  return list.filter((id) => !removed.includes(id));
}

// Expected matrix per the clarified D-61 table, written out per engine.
const NINE_TRIGGERS = without(EXPECTED_LISTS.TRIGGERS, "turn_start");
const ALL_GOALS = [...EXPECTED_LISTS.WIN_GOALS, ...EXPECTED_LISTS.LOSE_GOALS];
const EXPECTED_MATRIX: Record<
  string,
  {
    abilities: string[];
    entityKinds: string[];
    triggers: string[];
    conditions: string[];
    actions: string[];
    goals: string[];
  }
> = {
  platformer: {
    abilities: ["jump", "double_jump"],
    entityKinds: ["enemy", "coin", "key", "ghost", "wall", "projectile", "item"],
    triggers: NINE_TRIGGERS,
    conditions: ["flag_is", "has_item"],
    actions: [...EXPECTED_LISTS.ACTIONS],
    goals: ALL_GOALS,
  },
  top_down: {
    abilities: ["walk_4way"],
    entityKinds: [...EXPECTED_LISTS.ENTITY_KINDS],
    triggers: NINE_TRIGGERS,
    conditions: ["flag_is", "has_item"],
    actions: without(EXPECTED_LISTS.ACTIONS, "set_gravity"),
    goals: ALL_GOALS,
  },
  catcher_runner: {
    abilities: ["flap", "auto_run"],
    entityKinds: ["enemy", "coin", "ghost", "wall", "projectile", "item"],
    triggers: NINE_TRIGGERS,
    conditions: ["flag_is", "has_item"],
    actions: [...EXPECTED_LISTS.ACTIONS],
    goals: without(ALL_GOALS, "reach_exit"),
  },
  battle: {
    abilities: [],
    entityKinds: ["key", "item"],
    triggers: ["game_start", "health_zero", "turn_start"],
    conditions: ["flag_is", "has_item"],
    actions: ["change_health", "play_sound", "show_text", "set_flag", "screen_shake"],
    goals: [],
  },
};

const CATEGORY_TO_LIST = {
  abilities: ABILITIES,
  entityKinds: ENTITY_KINDS,
  triggers: TRIGGERS,
  conditions: CONDITIONS,
  actions: ACTIONS,
  goals: [...WIN_GOALS, ...LOSE_GOALS],
} as const;

type Category = keyof typeof CATEGORY_TO_LIST;
const CATEGORIES = Object.keys(CATEGORY_TO_LIST) as Category[];

function entryOf(engine: string): SupportEntry {
  const entry = (SUPPORT_MATRIX as Readonly<Record<string, SupportEntry | undefined>>)[engine];
  if (entry === undefined) throw new Error(`no support matrix entry for engine ${engine}`);
  return entry;
}

describe("vocabulary lists (R1.1, R1.2, R1.9)", () => {
  for (const name of Object.keys(EXPECTED_LISTS) as (keyof typeof EXPECTED_LISTS)[]) {
    it(`${name} holds the expected ids in console-spec order`, () => {
      expect([...ACTUAL_LISTS[name]]).toEqual([...EXPECTED_LISTS[name]]);
    });
  }

  it("has the expected list sizes", () => {
    expect(ENGINE_IDS.length).toBe(4);
    expect(ABILITIES.length).toBe(5);
    expect(ENTITY_KINDS.length).toBe(8);
    expect(TRIGGERS.length).toBe(10);
    expect(CONDITIONS.length).toBe(2);
    expect(ACTIONS.length).toBe(16);
    expect(WIN_GOALS.length).toBe(4);
    expect(LOSE_GOALS.length).toBe(2);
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

  it("uses no goal id in both the win and the lose list", () => {
    // health_zero is also a trigger id; goals and triggers are separate lists.
    const goals = [...WIN_GOALS, ...LOSE_GOALS];
    expect(new Set(goals).size).toBe(goals.length);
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
    expectTypeOf<Ability>().toEqualTypeOf<(typeof ABILITIES)[number]>();
    expectTypeOf<EntityKind>().toEqualTypeOf<(typeof ENTITY_KINDS)[number]>();
    expectTypeOf<Trigger>().toEqualTypeOf<(typeof TRIGGERS)[number]>();
    expectTypeOf<Condition>().toEqualTypeOf<(typeof CONDITIONS)[number]>();
    expectTypeOf<Action>().toEqualTypeOf<(typeof ACTIONS)[number]>();
    expectTypeOf<WinGoal>().toEqualTypeOf<(typeof WIN_GOALS)[number]>();
    expectTypeOf<LoseGoal>().toEqualTypeOf<(typeof LOSE_GOALS)[number]>();
    expectTypeOf<LabelStyleId>().toEqualTypeOf<(typeof LABEL_STYLE_IDS)[number]>();
    expectTypeOf<PaletteId>().toEqualTypeOf<(typeof PALETTE_IDS)[number]>();
  });

  it("narrow the literal ids", () => {
    expectTypeOf<"platformer">().toExtend<EngineId>();
    expectTypeOf<"nope">().not.toExtend<EngineId>();
    expectTypeOf<"jump">().toExtend<Ability>();
    expectTypeOf<"turn_start">().toExtend<Trigger>();
    expectTypeOf<"reach_exit">().toExtend<WinGoal>();
    expectTypeOf<"timer_out">().toExtend<LoseGoal>();
  });

  it("SfxPresetId is a string alias", () => {
    expectTypeOf<SfxPresetId>().toEqualTypeOf<string>();
  });

  it("SUPPORT_MATRIX is a read-only record keyed by engine id", () => {
    expectTypeOf(SUPPORT_MATRIX).toExtend<Readonly<Record<EngineId, SupportEntry>>>();
    expectTypeOf<SupportEntry["abilities"]>().toExtend<readonly Ability[]>();
    expectTypeOf<SupportEntry["entityKinds"]>().toExtend<readonly EntityKind[]>();
    expectTypeOf<SupportEntry["triggers"]>().toExtend<readonly Trigger[]>();
    expectTypeOf<SupportEntry["conditions"]>().toExtend<readonly Condition[]>();
    expectTypeOf<SupportEntry["actions"]>().toExtend<readonly Action[]>();
    expectTypeOf<SupportEntry["goals"]>().toExtend<readonly (WinGoal | LoseGoal)[]>();
  });
});

describe("frozen lists and matrix (R1.4)", () => {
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

  it("the matrix object is frozen and rejects a new, replaced, or deleted engine", () => {
    const matrix = SUPPORT_MATRIX as unknown as Record<string, unknown>;
    expect(Object.isFrozen(SUPPORT_MATRIX)).toBe(true);
    expect(() => {
      matrix.extra_engine = {};
    }).toThrow(TypeError);
    expect(() => {
      matrix.battle = {};
    }).toThrow(TypeError);
    expect(() => {
      delete matrix.platformer;
    }).toThrow(TypeError);
    expect(Object.keys(SUPPORT_MATRIX)).toHaveLength(4);
  });

  it("each matrix entry is frozen (one level down)", () => {
    for (const engine of ENGINE_IDS) {
      const entry = entryOf(engine);
      expect(Object.isFrozen(entry), `${engine} entry`).toBe(true);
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
  it("has exactly one entry per engine id, keyed by engine id", () => {
    expect(sorted(Object.keys(SUPPORT_MATRIX))).toEqual(sorted(ENGINE_IDS));
  });

  it("gives every entry the six always-present array categories and nothing else", () => {
    for (const engine of ENGINE_IDS) {
      const entry = entryOf(engine);
      expect(sorted(Object.keys(entry)), `${engine} keys`).toEqual(sorted(CATEGORIES));
      for (const category of CATEGORIES) {
        expect(Array.isArray(entry[category]), `${engine}.${category} is not an array`).toBe(true);
      }
    }
  });

  it("every id in an entry is a member of the matching vocabulary list", () => {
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

  it("no id appears twice in the same category of one entry", () => {
    for (const engine of ENGINE_IDS) {
      const entry = entryOf(engine);
      for (const category of CATEGORIES) {
        const list = entry[category] as readonly string[];
        expect(new Set(list).size, `${engine}.${category} has a duplicate id`).toBe(list.length);
      }
    }
  });

  it("goals is the flat list of win goal ids then lose goal ids, in that order", () => {
    for (const engine of ENGINE_IDS) {
      const goals = entryOf(engine).goals as readonly string[];
      const ranked = goals.map((id) =>
        (WIN_GOALS as readonly string[]).includes(id)
          ? 0
          : (LOSE_GOALS as readonly string[]).includes(id)
            ? 1
            : 2,
      );
      expect(ranked, `${engine} goals mix win and lose order`).toEqual([...ranked].sort());
      expect(ranked).not.toContain(2);
    }
  });
});

describe("SUPPORT_MATRIX contents (D-61)", () => {
  for (const engine of Object.keys(EXPECTED_MATRIX)) {
    for (const category of CATEGORIES) {
      it(`${engine}.${category} holds the expected ids`, () => {
        const expected = EXPECTED_MATRIX[engine]?.[category];
        expect(expected).toBeDefined();
        expect(sorted(entryOf(engine)[category] as readonly string[])).toEqual(
          sorted(expected as string[]),
        );
      });
    }
  }

  it("the platformer has no door, and the catcher has no key and no door", () => {
    expect(entryOf("platformer").entityKinds).not.toContain("door");
    expect(entryOf("catcher_runner").entityKinds).not.toContain("key");
    expect(entryOf("catcher_runner").entityKinds).not.toContain("door");
  });

  it("only top_down accepts door, and only battle accepts turn_start", () => {
    for (const engine of ENGINE_IDS) {
      const kinds = entryOf(engine).entityKinds as readonly string[];
      expect(kinds.includes("door"), `${engine} door`).toBe(engine === "top_down");
      const triggers = entryOf(engine).triggers as readonly string[];
      expect(triggers.includes("turn_start"), `${engine} turn_start`).toBe(engine === "battle");
    }
  });

  it("set_gravity is accepted by the platformer and the catcher only", () => {
    for (const engine of ENGINE_IDS) {
      const actions = entryOf(engine).actions as readonly string[];
      expect(actions.includes("set_gravity"), `${engine} set_gravity`).toBe(
        engine === "platformer" || engine === "catcher_runner",
      );
    }
  });

  it("reach_exit is accepted by the platformer and top_down only", () => {
    for (const engine of ENGINE_IDS) {
      const goals = entryOf(engine).goals as readonly string[];
      expect(goals.includes("reach_exit"), `${engine} reach_exit`).toBe(
        engine === "platformer" || engine === "top_down",
      );
    }
  });
});

describe("battle entry (R1.10, D-61)", () => {
  it("accepts no abilities and no goals", () => {
    expect([...entryOf("battle").abilities]).toEqual([]);
    expect([...entryOf("battle").goals]).toEqual([]);
  });

  it("accepts neither the win nor the lose action", () => {
    const actions = entryOf("battle").actions as readonly string[];
    expect(actions).not.toContain("win");
    expect(actions).not.toContain("lose");
  });

  it("accepts turn_start and no timer", () => {
    const triggers = entryOf("battle").triggers as readonly string[];
    expect(triggers).toContain("turn_start");
    expect(triggers).not.toContain("timer");
  });
});

describe("every vocabulary id is usable (R1.6)", () => {
  const usedBy = (category: Category, id: string): string[] =>
    ENGINE_IDS.filter((engine) => (entryOf(engine)[category] as readonly string[]).includes(id));

  for (const category of CATEGORIES) {
    it(`every ${category} id appears under at least one engine`, () => {
      for (const id of CATEGORY_TO_LIST[category]) {
        expect(usedBy(category, id), `${category} id ${id} is accepted by no engine`).not.toEqual(
          [],
        );
      }
    });
  }
});

describe("index re-export (R1.3)", () => {
  it("re-exports the vocabulary from the package index", () => {
    expect(schemaIndex.ENGINE_IDS).toBe(ENGINE_IDS);
    expect(schemaIndex.ABILITIES).toBe(ABILITIES);
    expect(schemaIndex.ENTITY_KINDS).toBe(ENTITY_KINDS);
    expect(schemaIndex.TRIGGERS).toBe(TRIGGERS);
    expect(schemaIndex.CONDITIONS).toBe(CONDITIONS);
    expect(schemaIndex.ACTIONS).toBe(ACTIONS);
    expect(schemaIndex.WIN_GOALS).toBe(WIN_GOALS);
    expect(schemaIndex.LOSE_GOALS).toBe(LOSE_GOALS);
    expect(schemaIndex.LABEL_STYLE_IDS).toBe(LABEL_STYLE_IDS);
    expect(schemaIndex.PALETTE_IDS).toBe(PALETTE_IDS);
    expect(schemaIndex.SFX_PRESET_IDS).toBe(SFX_PRESET_IDS);
    expect(schemaIndex.SUPPORT_MATRIX).toBe(SUPPORT_MATRIX);
  });
});
