// Pins the rule interpreter: triggers, conditions, the action queue, counters, flags, and the
// inventory, using small hand-built recipes. Touch, area, and entity-destroyed triggers and the
// entity actions arrive with task 5.4 and are not tested here.
// Spec: game-schema-and-template-system, task 5.2. Requirements 8.2, 8.3, 8.4, 8.6, 8.7, 8.8,
// 8.11, 8.12, 11.1, 11.6, 11.7.
import { BUTTON, type ButtonName } from "@retrogenie/console";
import { ABILITIES, PALETTE_IDS, type ValidRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { createGame, type Entity, type GameState } from "./state";
import { stepGame } from "./step";

// ----- fixture: a quiet four_way recipe, so nothing moves unless a test makes it -----
// The engine trusts the ValidRecipe brand, so the fixture is cast. Every field follows the schema.
const tileRows = (shade: string): string[] => Array.from({ length: 8 }, () => shade.repeat(8));

const rule = (
  id: string,
  trigger: Record<string, unknown>,
  actions: Record<string, unknown>[],
  condition: Record<string, unknown> | null = null,
) => ({ id, trigger, condition, actions });

const addCounter = (counter: string, amount: number) => ({ type: "add_counter", counter, amount });
const setCounter = (counter: string, value: number) => ({ type: "set_counter", counter, value });
const setFlag = (flag: string, value: boolean) => ({ type: "set_flag", flag, value });
const self = { ref: "player" } as const;
const changeHealth = (amount: number) => ({ type: "change_health", target: self, amount });

const gameStart = { type: "game_start" } as const;
const timer = (frames: number, repeat: boolean) => ({ type: "timer", frames, repeat });
const pressed = (button: string) => ({ type: "button_pressed", button });
const flagIs = (flag: string, value: boolean) => ({ type: "flag_is", flag, value });

interface Options {
  rules?: unknown[];
  startingItems?: string[];
  winGoals?: unknown[];
  loseGoals?: unknown[];
  health?: number;
}

function build(options: Options = {}): ValidRecipe {
  const raw = {
    schemaVersion: 1,
    engine: "arcade",
    engineVersion: 1,
    templateId: "test-recipe",
    title: "RULES TEST",
    world: { gravity: 0, wrap: false },
    player: {
      control: "four_way",
      abilities: ["dash"],
      health: options.health ?? 3,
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
    counters: [
      { id: "score", label: "SCORE", start: 0, max: 100 },
      { id: "aux", label: "AUX", start: 0, max: 50 },
    ],
    entityDefs: [
      {
        id: "plain_coin",
        kind: "coin",
        role: "neutral",
        size: 8,
        artSlot: "blob_art",
        gravity: false,
        health: 1,
        damage: 0,
        reward: null,
        behaviors: [],
      },
      {
        id: "brass_key",
        kind: "key",
        role: "collectible",
        size: 8,
        artSlot: "blob_art",
        gravity: false,
        health: 1,
        damage: 0,
        reward: null,
        behaviors: [],
      },
      {
        id: "gold_key",
        kind: "key",
        role: "collectible",
        size: 8,
        artSlot: "blob_art",
        gravity: false,
        health: 1,
        damage: 0,
        reward: null,
        behaviors: [],
      },
    ],
    rules: options.rules ?? [],
    winGoals: options.winGoals ?? [],
    loseGoals: options.loseGoals ?? [],
    levels: [
      {
        id: "level_one",
        width: 16,
        height: 8,
        legend: [{ ch: ".", tile: "floor" }],
        rows: Array.from({ length: 8 }, () => ".".repeat(16)),
        solidTiles: [],
        start: { x: 1, y: 1 },
        areas: [],
        placements: [],
        spawners: [],
      },
    ],
    assets: [
      { id: "floor", kind: "tile", rows: tileRows("1") },
      { id: "blob", kind: "tile", rows: tileRows("2") },
    ],
    artSlots: [{ id: "blob_art", frames: [["blob"]] }],
    audioSlots: [],
    skin: { palette: PALETTE_IDS[0], labelStyle: "plain_cart" },
    startingItems: options.startingItems ?? [],
  };
  return raw as unknown as ValidRecipe;
}

const fresh = (options: Options = {}, seed = 1): GameState => createGame(build(options), seed);

// Steps once per mask and returns every state after each step.
function run(start: GameState, masks: readonly number[]): GameState[] {
  const states: GameState[] = [];
  let current = start;
  for (const mask of masks) {
    current = stepGame(current, mask).state;
    states.push(current);
  }
  return states;
}

const idle = (frames: number): number[] => Array.from({ length: frames }, () => 0);

function last(states: readonly GameState[]): GameState {
  const state = states[states.length - 1];
  if (!state) throw new Error("no states");
  return state;
}

function at(states: readonly GameState[], step: number): GameState {
  const state = states[step - 1];
  if (!state) throw new Error(`no state after step ${step}`);
  return state;
}

// Counter values by recipe position: 0 is score, 1 is aux.
const score = (s: GameState): number => s.counters[0] ?? -1;
const aux = (s: GameState): number => s.counters[1] ?? -1;

function flag(state: GameState, name: string): number {
  const index = state.def.flagNames.indexOf(name);
  if (index < 0) throw new Error(`unknown flag ${name}`);
  return state.flags[index] ?? 0;
}

describe("game_start trigger", () => {
  it("fires in the first frame of the level and only once", () => {
    const states = run(
      fresh({ rules: [rule("begin", gameStart, [addCounter("score", 1)])] }),
      idle(5),
    );
    expect(score(at(states, 1))).toBe(1);
    expect(score(last(states))).toBe(1);
  });

  it("does not fire before any frame has run", () => {
    expect(score(fresh({ rules: [rule("begin", gameStart, [addCounter("score", 1)])] }))).toBe(0);
  });
});

describe("button_pressed trigger", () => {
  it("fires only on a rising edge: held, released, and pressed again", () => {
    const rules = [rule("press_a", pressed("a"), [addCounter("score", 1)])];
    const a = BUTTON.a;
    const states = run(fresh({ rules }), [a, a, a, 0, a, a]);
    expect(score(at(states, 1))).toBe(1);
    expect(score(at(states, 3))).toBe(1);
    expect(score(at(states, 4))).toBe(1);
    expect(score(at(states, 5))).toBe(2);
    expect(score(at(states, 6))).toBe(2);
  });

  it("fires in frame 1 for a button already held, because the mask before frame 1 is released", () => {
    const rules = [rule("press_b", pressed("b"), [addCounter("score", 1)])];
    expect(score(at(run(fresh({ rules }), [BUTTON.b]), 1))).toBe(1);
  });

  it("fires only for the named button", () => {
    const rules = [rule("press_a", pressed("a"), [addCounter("score", 1)])];
    const states = run(fresh({ rules }), [BUTTON.b, BUTTON.b | BUTTON.up, BUTTON.right]);
    expect(score(last(states))).toBe(0);
  });

  it.each(["right", "left", "up", "down", "a", "b", "select"] as ButtonName[])(
    "fires for %s",
    (button) => {
      const rules = [rule("press", pressed(button), [addCounter("score", 1)])];
      const states = run(fresh({ rules }), [0, BUTTON[button], BUTTON[button], 0]);
      expect(score(at(states, 1))).toBe(0);
      expect(score(at(states, 2))).toBe(1);
      expect(score(last(states))).toBe(1);
    },
  );

  it("fires when another button is held and the named one is newly pressed", () => {
    const rules = [rule("press_b", pressed("b"), [addCounter("score", 1)])];
    const states = run(fresh({ rules }), [BUTTON.a, BUTTON.a | BUTTON.b]);
    expect(score(at(states, 1))).toBe(0);
    expect(score(at(states, 2))).toBe(1);
  });
});

describe("timer trigger", () => {
  it("fires once when the level frame equals its frames", () => {
    const rules = [rule("once", timer(3, false), [addCounter("score", 1)])];
    const states = run(fresh({ rules }), idle(10));
    expect(score(at(states, 2))).toBe(0);
    expect(score(at(states, 3))).toBe(1);
    expect(score(last(states))).toBe(1);
  });

  it("fires at every multiple of its frames when it repeats", () => {
    const rules = [rule("again", timer(3, true), [addCounter("score", 1)])];
    const states = run(fresh({ rules }), idle(10));
    expect(score(at(states, 2))).toBe(0);
    expect(score(at(states, 3))).toBe(1);
    expect(score(at(states, 5))).toBe(1);
    expect(score(at(states, 6))).toBe(2);
    expect(score(last(states))).toBe(3);
  });
});

describe("counter_reached trigger", () => {
  it("fires in the first frame after the counter reaches the value, and only once", () => {
    const rules = [
      rule("bump", timer(1, false), [addCounter("score", 5)]),
      rule("reached", { type: "counter_reached", counter: "score", value: 5 }, [
        addCounter("aux", 1),
      ]),
    ];
    const states = run(fresh({ rules }), idle(6));
    expect(score(at(states, 1))).toBe(5);
    // Rules see the state at the start of the phase, so the new value is seen a frame later.
    expect(aux(at(states, 1))).toBe(0);
    expect(aux(at(states, 2))).toBe(1);
    expect(aux(last(states))).toBe(1);
  });

  it("does not fire while the counter stays below the value", () => {
    const rules = [
      rule("bump", timer(1, false), [addCounter("score", 4)]),
      rule("reached", { type: "counter_reached", counter: "score", value: 5 }, [
        addCounter("aux", 1),
      ]),
    ];
    expect(aux(last(run(fresh({ rules }), idle(6))))).toBe(0);
  });

  it("fires when the counter is above the value", () => {
    const rules = [
      rule("bump", timer(1, false), [addCounter("score", 9)]),
      rule("reached", { type: "counter_reached", counter: "score", value: 5 }, [
        addCounter("aux", 1),
      ]),
    ];
    expect(aux(last(run(fresh({ rules }), idle(4))))).toBe(1);
  });
});

describe("health_zero trigger", () => {
  it("fires once after the player's health goes from above zero to zero", () => {
    const rules = [
      rule("wound", timer(2, false), [changeHealth(-3)]),
      rule("dead", { type: "health_zero", who: { match: "player" } }, [addCounter("score", 1)]),
    ];
    const states = run(fresh({ rules }), idle(8));
    expect(at(states, 2).playerHealth).toBe(0);
    expect(score(at(states, 2))).toBe(0);
    expect(score(at(states, 4))).toBe(1);
    expect(score(last(states))).toBe(1);
  });

  it("does not fire while health stays above zero", () => {
    const rules = [
      rule("wound", timer(2, false), [changeHealth(-2)]),
      rule("dead", { type: "health_zero", who: { match: "player" } }, [addCounter("score", 1)]),
    ];
    const states = run(fresh({ rules }), idle(8));
    expect(last(states).playerHealth).toBe(1);
    expect(score(last(states))).toBe(0);
  });
});

describe("all_collected trigger", () => {
  const coinDef = 0;
  const coin = (index: number): Entity => ({
    index,
    def: coinDef,
    x: 12 * 8 * 256,
    y: 5 * 8 * 256,
    vx: 0,
    vy: 0,
    hp: 1,
    dir: 1,
    age: 0,
    owner: 0,
  });
  const rules = [
    rule("all_gone", { type: "all_collected", kind: "coin" }, [addCounter("score", 1)]),
  ];

  it("fires once after the level had a live entity of the kind and then has none", () => {
    const start = fresh({ rules });
    start.entities.push(coin(0));
    start.nextIndex = 1;
    const withCoin = run(start, idle(3));
    expect(score(last(withCoin))).toBe(0);
    const emptied = structuredClone(last(withCoin));
    emptied.entities = [];
    const after = run(emptied, idle(4));
    expect(score(last(after))).toBe(1);
  });

  it("never fires when the level never had an entity of the kind", () => {
    expect(score(last(run(fresh({ rules }), idle(10))))).toBe(0);
  });
});

describe("conditions", () => {
  it("flag_is true lets a rule fire once the flag is on", () => {
    const rules = [
      rule("raise", timer(1, false), [setFlag("lit", true)]),
      rule("when_lit", timer(2, false), [addCounter("score", 1)], flagIs("lit", true)),
    ];
    expect(score(last(run(fresh({ rules }), idle(4))))).toBe(1);
  });

  it("flag_is true blocks a rule while the flag is off", () => {
    const rules = [
      rule("raise", timer(3, false), [setFlag("lit", true)]),
      rule("when_lit", timer(2, false), [addCounter("score", 1)], flagIs("lit", true)),
    ];
    expect(score(last(run(fresh({ rules }), idle(6))))).toBe(0);
  });

  it("flag_is false is true for a flag that was never set", () => {
    const rules = [
      rule("when_dark", timer(1, false), [addCounter("score", 1)], flagIs("lit", false)),
      rule("raise", timer(5, false), [setFlag("lit", true)]),
    ];
    expect(score(last(run(fresh({ rules }), idle(3))))).toBe(1);
  });

  it("a false condition uses the firing of an armed rule, so it never fires later", () => {
    const rules = [
      rule("late_start", gameStart, [addCounter("score", 5)], flagIs("go", true)),
      rule("raise", timer(2, false), [setFlag("go", true)]),
    ];
    const states = run(fresh({ rules }), idle(6));
    expect(flag(last(states), "go")).toBe(1);
    expect(score(last(states))).toBe(0);
  });

  it("a false condition uses the firing of an edge trigger until its next edge", () => {
    const rules = [
      rule("gated", pressed("a"), [addCounter("score", 1)], flagIs("go", true)),
      rule("raise", timer(2, false), [setFlag("go", true)]),
    ];
    const a = BUTTON.a;
    // Press in frame 1 (flag off, no fire). Held through frames 2 and 3 (flag on, no new edge).
    const held = run(fresh({ rules }), [a, a, a]);
    expect(score(last(held))).toBe(0);
    // Release, then press again with the flag on.
    const again = run(last(held), [0, a]);
    expect(score(last(again))).toBe(1);
  });

  it("has_item is true for a starting item and false for another one", () => {
    const rules = [
      rule("has_brass", gameStart, [addCounter("score", 1)], {
        type: "has_item",
        item: "brass_key",
      }),
      rule("has_gold", gameStart, [addCounter("aux", 1)], { type: "has_item", item: "gold_key" }),
    ];
    const state = last(run(fresh({ rules, startingItems: ["brass_key"] }), idle(1)));
    expect(score(state)).toBe(1);
    expect(aux(state)).toBe(0);
  });

  it("starts the inventory from the recipe's starting items", () => {
    expect(fresh({ startingItems: [] }).inventory).toHaveLength(0);
    expect(fresh({ startingItems: ["brass_key"] }).inventory).toHaveLength(1);
    expect(fresh({ startingItems: ["brass_key", "gold_key"] }).inventory).toHaveLength(2);
  });
});

describe("frame-start snapshot", () => {
  const raise = rule("raise", timer(1, true), [setFlag("lit", true)]);
  const reader = rule("reader", timer(1, true), [addCounter("score", 1)], flagIs("lit", true));

  it("an action's effect is first seen by the next frame", () => {
    const states = run(fresh({ rules: [raise, reader] }), idle(3));
    expect(flag(at(states, 1), "lit")).toBe(1);
    expect(score(at(states, 1))).toBe(0);
    expect(score(at(states, 2))).toBe(1);
    expect(score(at(states, 3))).toBe(2);
  });

  it("gives the same result when the reading rule comes first in the recipe", () => {
    const states = run(fresh({ rules: [reader, raise] }), idle(3));
    expect(score(at(states, 1))).toBe(0);
    expect(score(at(states, 2))).toBe(1);
    expect(score(at(states, 3))).toBe(2);
  });

  it("a counter changed by one rule does not arm another rule in the same frame", () => {
    const rules = [
      rule("bump", gameStart, [addCounter("score", 1)]),
      rule("reached", { type: "counter_reached", counter: "score", value: 1 }, [
        addCounter("aux", 1),
      ]),
    ];
    const states = run(fresh({ rules }), idle(3));
    expect(aux(at(states, 1))).toBe(0);
    expect(aux(at(states, 2))).toBe(1);
  });
});

describe("counters", () => {
  it("add_counter adds and set_counter sets", () => {
    const rules = [rule("go", gameStart, [setCounter("score", 40), addCounter("score", 2)])];
    expect(score(last(run(fresh({ rules }), idle(1))))).toBe(42);
  });

  it("clamps add_counter to 0 and to max", () => {
    const high = [rule("go", gameStart, [addCounter("score", 5000)])];
    expect(score(last(run(fresh({ rules: high }), idle(1))))).toBe(100);
    const low = [rule("go", gameStart, [setCounter("score", 3), addCounter("score", -50)])];
    expect(score(last(run(fresh({ rules: low }), idle(1))))).toBe(0);
  });

  it("clamps set_counter to the counter's own max", () => {
    const rules = [rule("go", gameStart, [setCounter("aux", 999_999), setCounter("score", 7)])];
    const state = last(run(fresh({ rules }), idle(1)));
    expect(aux(state)).toBe(50);
    expect(score(state)).toBe(7);
  });

  it("keeps adding past a clamp without overflow", () => {
    const rules = [rule("go", timer(1, true), [addCounter("score", 999_999)])];
    const state = last(run(fresh({ rules }), idle(5)));
    expect(score(state)).toBe(100);
  });
});

describe("action queue order", () => {
  it("applies the actions of one rule in list order", () => {
    const setThenAdd = [rule("go", gameStart, [setCounter("score", 5), addCounter("score", 3)])];
    expect(score(last(run(fresh({ rules: setThenAdd }), idle(1))))).toBe(8);
    const addThenSet = [rule("go", gameStart, [addCounter("score", 3), setCounter("score", 5)])];
    expect(score(last(run(fresh({ rules: addThenSet }), idle(1))))).toBe(5);
  });

  it("applies the actions of several rules in recipe order", () => {
    const rules = [
      rule("first", gameStart, [setCounter("score", 10)]),
      rule("second", gameStart, [addCounter("score", 1)]),
    ];
    expect(score(last(run(fresh({ rules }), idle(1))))).toBe(11);
    const swapped = [rules[1], rules[0]];
    expect(score(last(run(fresh({ rules: swapped }), idle(1))))).toBe(10);
  });
});

describe("state actions", () => {
  it("set_flag turns a flag on and off, one entry per distinct name sorted by name", () => {
    const rules = [
      rule("go", gameStart, [setFlag("zed", true), setFlag("alpha", true), setFlag("zed", false)]),
    ];
    const state = last(run(fresh({ rules }), idle(1)));
    expect(state.def.flagNames).toEqual(["alpha", "zed"]);
    expect(flag(state, "alpha")).toBe(1);
    expect(flag(state, "zed")).toBe(0);
  });

  it("change_health lowers and raises the player's health, clamped from 0 to 99", () => {
    const hurt = [rule("go", gameStart, [changeHealth(-1)])];
    expect(last(run(fresh({ rules: hurt }), idle(1))).playerHealth).toBe(2);
    const dead = [rule("go", gameStart, [changeHealth(-50)])];
    expect(last(run(fresh({ rules: dead }), idle(1))).playerHealth).toBe(0);
    const heal = [rule("go", gameStart, [changeHealth(99), changeHealth(99)])];
    expect(last(run(fresh({ rules: heal }), idle(1))).playerHealth).toBe(99);
  });

  it("a selector with nothing to act on does nothing", () => {
    const rules = [
      rule("go", gameStart, [
        { type: "change_health", target: { ref: "event_entity" }, amount: -2 },
        { type: "change_health", target: { ref: "def", def: "plain_coin" }, amount: -2 },
      ]),
    ];
    expect(last(run(fresh({ rules }), idle(1))).playerHealth).toBe(3);
  });

  it("set_gravity sets the world gravity", () => {
    const rules = [rule("go", gameStart, [{ type: "set_gravity", gravity: 24 }])];
    expect(last(run(fresh({ rules }), idle(1))).gravity).toBe(24);
  });

  it("toggle_ability turns an ability on and off", () => {
    const dash = 1 << ABILITIES.indexOf("dash");
    const phase = 1 << ABILITIES.indexOf("phase");
    const on = [rule("go", gameStart, [{ type: "toggle_ability", ability: "phase", on: true }])];
    const start = fresh({ rules: on });
    expect(start.abilityMask).toBe(dash);
    expect(last(run(start, idle(1))).abilityMask).toBe(dash | phase);
    const off = [rule("go", gameStart, [{ type: "toggle_ability", ability: "dash", on: false }])];
    expect(last(run(fresh({ rules: off }), idle(1))).abilityMask).toBe(0);
  });

  it("show_text sets the HUD text", () => {
    const rules = [rule("go", gameStart, [{ type: "show_text", text: "BOO" }])];
    expect(last(run(fresh({ rules }), idle(1))).hudText).toBe("BOO");
  });

  it("screen_shake starts a shake of at most the given frames", () => {
    const rules = [rule("go", gameStart, [{ type: "screen_shake", frames: 5 }])];
    const shake = last(run(fresh({ rules }), idle(1))).shake;
    expect(shake).toBeGreaterThan(0);
    expect(shake).toBeLessThanOrEqual(5);
  });
});

describe("the frame always ends", () => {
  it("does not throw for a rule with the largest action list", () => {
    const actions = Array.from({ length: 8 }, () => addCounter("score", 1));
    const rules = Array.from({ length: 64 }, (_, i) => rule(`rule_${i}`, timer(1, true), actions));
    const state = last(run(fresh({ rules }), idle(3)));
    expect(score(state)).toBe(100);
  });

  it("is deterministic: two runs of the same inputs agree on every counter and flag", () => {
    const rules = [
      rule("tick", timer(2, true), [addCounter("score", 3), setFlag("odd", true)]),
      rule("press", pressed("a"), [addCounter("aux", 1)]),
    ];
    const masks = [BUTTON.a, 0, BUTTON.a, BUTTON.a, 0, BUTTON.a, 0, 0];
    const one = run(fresh({ rules }, 9), masks);
    const two = run(fresh({ rules }, 9), masks);
    expect(two.map((s) => s.counters)).toEqual(one.map((s) => s.counters));
    expect(two.map((s) => [...s.flags])).toEqual(one.map((s) => [...s.flags]));
  });
});
