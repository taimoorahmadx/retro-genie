// Pins the frame loop: phase order, win and lose outcomes, the frozen state after an outcome, and
// level changes. Hand-built recipes only; movement, collisions, and spawners arrive in 5.3 and 5.4.
// Spec: game-schema-and-template-system, task 5.2. Requirements 8.1, 8.6, 8.7, 8.11, 8.12, 11.3,
// 11.4, 11.5, 11.6.
import { BUTTON } from "@retrogenie/console";
import { ABILITIES, PALETTE_IDS, type ValidRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { createGame, type Entity, type GameState, hashGameState } from "./state";
import { stepGame } from "./step";

// ----- fixture: a quiet four_way recipe with three levels -----
// The engine trusts the ValidRecipe brand, so the fixture is cast. Every field follows the schema.
const tileRows = (shade: string): string[] => Array.from({ length: 8 }, () => shade.repeat(8));

const rule = (
  id: string,
  trigger: Record<string, unknown>,
  actions: Record<string, unknown>[],
  condition: Record<string, unknown> | null = null,
) => ({ id, trigger, condition, actions });

const addCounter = (counter: string, amount: number) => ({ type: "add_counter", counter, amount });
const setFlag = (flag: string, value: boolean) => ({ type: "set_flag", flag, value });
const changeLevel = (level: string) => ({ type: "change_level", level });
const changeHealth = (amount: number) => ({
  type: "change_health",
  target: { ref: "player" },
  amount,
});
const gameStart = { type: "game_start" } as const;
const timer = (frames: number, repeat: boolean) => ({ type: "timer", frames, repeat });
const WIN = { type: "win" } as const;
const LOSE = { type: "lose" } as const;

const TILE = 8 * 256;
const level = (id: string, start: { x: number; y: number }, areas: unknown[] = []) => ({
  id,
  width: 16,
  height: 8,
  legend: [{ ch: ".", tile: "floor" }],
  rows: Array.from({ length: 8 }, () => ".".repeat(16)),
  solidTiles: [],
  start,
  areas,
  placements: [],
  spawners: [],
});

interface Options {
  rules?: unknown[];
  startingItems?: string[];
  winGoals?: unknown[];
  loseGoals?: unknown[];
  areas?: unknown[];
}

function build(options: Options = {}): ValidRecipe {
  const raw = {
    schemaVersion: 1,
    engine: "arcade",
    engineVersion: 1,
    templateId: "test-recipe",
    title: "STEP TEST",
    world: { gravity: 0, wrap: false },
    player: {
      control: "four_way",
      abilities: ["dash"],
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
    counters: [
      { id: "score", label: "SCORE", start: 0, max: 100 },
      { id: "aux", label: "AUX", start: 0, max: 50 },
      { id: "reach", label: "REACH", start: 0, max: 50 },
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
    ],
    rules: options.rules ?? [],
    winGoals: options.winGoals ?? [],
    loseGoals: options.loseGoals ?? [],
    levels: [
      level("level_one", { x: 1, y: 1 }, options.areas ?? []),
      level("level_two", { x: 3, y: 2 }),
      level("level_three", { x: 5, y: 4 }),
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

const counter = (s: GameState, index: number): number => s.counters[index] ?? -1;
const score = (s: GameState): number => counter(s, 0);
const aux = (s: GameState): number => counter(s, 1);
const reach = (s: GameState): number => counter(s, 2);

function flag(state: GameState, name: string): number {
  const index = state.def.flagNames.indexOf(name);
  if (index < 0) throw new Error(`unknown flag ${name}`);
  return state.flags[index] ?? 0;
}

const coinAt = (index: number): Entity => ({
  index,
  def: 0,
  x: 12 * TILE,
  y: 5 * TILE,
  vx: 0,
  vy: 0,
  hp: 1,
  dir: 1,
  age: 0,
  owner: 0,
});

describe("stepGame: frame counters and phase order", () => {
  it("advances frame and levelFrame by one and shifts the button masks", () => {
    const [first, second] = run(fresh(), [BUTTON.a, BUTTON.b]);
    expect(first?.frame).toBe(1);
    expect(first?.levelFrame).toBe(1);
    expect(first?.prevButtons).toBe(0);
    expect(first?.buttons).toBe(BUTTON.a);
    expect(second?.frame).toBe(2);
    expect(second?.prevButtons).toBe(BUTTON.a);
    expect(second?.buttons).toBe(BUTTON.b);
  });

  it("checks the goals after the rules: an action's counter change meets a goal in the same frame", () => {
    const state = last(
      run(
        fresh({
          rules: [rule("go", gameStart, [addCounter("score", 5)])],
          winGoals: [{ type: "reach_counter", counter: "score", value: 5 }],
        }),
        idle(1),
      ),
    );
    expect(state.outcome).toBe(1);
  });

  it("applies a level change after the win and lose checks of the same frame", () => {
    const rules = [rule("go", gameStart, [changeLevel("level_two")])];
    const state = last(
      run(fresh({ rules, loseGoals: [{ type: "timer_out", frames: 1 }] }), idle(1)),
    );
    // The lose goal reads level one's frame 1 before the level changes.
    expect(state.outcome).toBe(2);
  });

  it("does not change the arguments", () => {
    const rules = [
      rule("go", timer(1, true), [addCounter("score", 1), setFlag("lit", true), changeHealth(-1)]),
    ];
    const state = fresh({ rules });
    const copy = structuredClone(state);
    stepGame(state, BUTTON.a);
    expect(state).toEqual(copy);
    expect(hashGameState(state)).toBe(hashGameState(copy));
  });

  it("gives equal hashes on every frame for two runs, and after resuming from a snapshot", () => {
    const rules = [
      rule("tick", timer(2, true), [addCounter("score", 1)]),
      rule("press", { type: "button_pressed", button: "a" }, [setFlag("lit", true)]),
    ];
    const masks = [0, BUTTON.a, BUTTON.a, 0, BUTTON.a, 0, 0, BUTTON.b, BUTTON.a, 0];
    const one = run(fresh({ rules }, 5), masks);
    const two = run(fresh({ rules }, 5), masks);
    expect(two.map(hashGameState)).toEqual(one.map(hashGameState));
    const resumed = run(structuredClone(at(one, 4)), masks.slice(4));
    expect(resumed.map(hashGameState)).toEqual(one.slice(4).map(hashGameState));
  });
});

describe("rearming and once-per-level triggers", () => {
  const rules = [
    rule("start_count", gameStart, [addCounter("score", 1)]),
    rule("tick", timer(2, false), [addCounter("aux", 1)]),
    rule("reached", { type: "counter_reached", counter: "score", value: 1 }, [
      addCounter("reach", 1),
    ]),
    rule("go", timer(3, false), [changeLevel("level_two"), setFlag("left", true)], {
      type: "flag_is",
      flag: "left",
      value: false,
    }),
  ];

  it("fires each once-per-level trigger once in level one", () => {
    const states = run(fresh({ rules }), idle(3));
    const state = last(states);
    expect(score(state)).toBe(1);
    expect(aux(state)).toBe(1);
    expect(reach(state)).toBe(1);
    expect(state.levelIndex).toBe(1);
  });

  it("rearms game_start, a one-shot timer, and counter_reached on a level change", () => {
    const states = run(fresh({ rules }), idle(8));
    const state = last(states);
    expect(state.levelIndex).toBe(1);
    expect(score(state)).toBe(2);
    expect(aux(state)).toBe(2);
    expect(reach(state)).toBe(2);
  });

  it("fires game_start in the first frame of the new level, not the frame of the change", () => {
    const states = run(fresh({ rules }), idle(5));
    expect(score(at(states, 3))).toBe(1);
    expect(score(at(states, 4))).toBe(2);
  });
});

describe("outcomes: win and lose actions", () => {
  it("a win action sets the win outcome", () => {
    const state = last(run(fresh({ rules: [rule("go", gameStart, [WIN])] }), idle(1)));
    expect(state.outcome).toBe(1);
  });

  it("a lose action sets the lose outcome", () => {
    const state = last(run(fresh({ rules: [rule("go", gameStart, [LOSE])] }), idle(1)));
    expect(state.outcome).toBe(2);
  });

  it("keeps the first outcome of one rule's actions", () => {
    expect(last(run(fresh({ rules: [rule("go", gameStart, [WIN, LOSE])] }), idle(1))).outcome).toBe(
      1,
    );
    expect(last(run(fresh({ rules: [rule("go", gameStart, [LOSE, WIN])] }), idle(1))).outcome).toBe(
      2,
    );
  });

  it("keeps the first outcome across rules in recipe order", () => {
    const rules = [rule("a", gameStart, [LOSE]), rule("b", gameStart, [WIN])];
    expect(last(run(fresh({ rules }), idle(1))).outcome).toBe(2);
  });

  it("a win action beats a lose goal met in the same frame", () => {
    const rules = [rule("go", gameStart, [addCounter("score", 1), WIN])];
    const loseGoals = [{ type: "reach_counter", counter: "score", value: 1 }];
    expect(last(run(fresh({ rules, loseGoals }), idle(1))).outcome).toBe(1);
  });

  it("a lose action beats a win goal met in the same frame", () => {
    const rules = [rule("go", gameStart, [addCounter("score", 1), LOSE])];
    const winGoals = [{ type: "reach_counter", counter: "score", value: 1 }];
    expect(last(run(fresh({ rules, winGoals }), idle(1))).outcome).toBe(2);
  });

  it("starts with no outcome", () => {
    expect(fresh().outcome).toBe(0);
    expect(last(run(fresh(), idle(5))).outcome).toBe(0);
  });
});

describe("outcomes: goals", () => {
  it("survive wins when the level frame reaches its frames", () => {
    const states = run(fresh({ winGoals: [{ type: "survive", frames: 5 }] }), idle(6));
    expect(at(states, 4).outcome).toBe(0);
    expect(at(states, 5).outcome).toBe(1);
  });

  it("timer_out loses when the level frame reaches its frames", () => {
    const states = run(fresh({ loseGoals: [{ type: "timer_out", frames: 4 }] }), idle(5));
    expect(at(states, 3).outcome).toBe(0);
    expect(at(states, 4).outcome).toBe(2);
  });

  it("reach_counter wins at or above the value, and not below it", () => {
    const rules = [rule("bump", timer(2, true), [addCounter("score", 3)])];
    const winGoals = [{ type: "reach_counter", counter: "score", value: 7 }];
    const states = run(fresh({ rules, winGoals }), idle(8));
    expect(at(states, 4).outcome).toBe(0);
    expect(score(at(states, 4))).toBe(6);
    expect(at(states, 6).outcome).toBe(1);
  });

  it("reach_counter loses at or above the value", () => {
    const rules = [rule("bump", gameStart, [addCounter("aux", 9)])];
    const loseGoals = [{ type: "reach_counter", counter: "aux", value: 9 }];
    expect(last(run(fresh({ rules, loseGoals }), idle(1))).outcome).toBe(2);
  });

  it("health_zero loses in the frame the player's health reaches 0", () => {
    const rules = [rule("hurt", timer(2, false), [changeHealth(-3)])];
    const states = run(fresh({ rules, loseGoals: [{ type: "health_zero" }] }), idle(3));
    expect(at(states, 1).outcome).toBe(0);
    expect(at(states, 2).playerHealth).toBe(0);
    expect(at(states, 2).outcome).toBe(2);
  });

  it("health_zero does not lose while health stays above 0", () => {
    const rules = [rule("hurt", timer(2, false), [changeHealth(-2)])];
    const states = run(fresh({ rules, loseGoals: [{ type: "health_zero" }] }), idle(5));
    expect(last(states).outcome).toBe(0);
  });

  it("reach_exit wins while the player overlaps the area, and not outside it", () => {
    const areas = [{ id: "exit_zone", x: 4, y: 2, w: 2, h: 2 }];
    const winGoals = [{ type: "reach_exit", area: "exit_zone" }];
    const outside = fresh({ areas, winGoals });
    outside.player.x = 12 * TILE;
    outside.player.y = 5 * TILE;
    expect(last(run(outside, idle(3))).outcome).toBe(0);
    const inside = fresh({ areas, winGoals });
    inside.player.x = 4 * TILE + 4 * 256;
    inside.player.y = 2 * TILE + 4 * 256;
    expect(last(run(inside, idle(1))).outcome).toBe(1);
  });

  it("collect_all wins after the level had a live entity of the kind and has none", () => {
    const winGoals = [{ type: "collect_all", kind: "coin" }];
    const start = fresh({ winGoals });
    start.entities.push(coinAt(0));
    start.nextIndex = 1;
    const withCoin = run(start, idle(3));
    expect(last(withCoin).outcome).toBe(0);
    const emptied = structuredClone(last(withCoin));
    emptied.entities = [];
    expect(last(run(emptied, idle(2))).outcome).toBe(1);
  });

  it("collect_all does not win in a level that never had an entity of the kind", () => {
    const winGoals = [{ type: "collect_all", kind: "coin" }];
    expect(last(run(fresh({ winGoals }), idle(10))).outcome).toBe(0);
  });

  it("checks the win goals before the lose goals when both are met in one frame", () => {
    const rules = [rule("go", gameStart, [addCounter("score", 2)])];
    const winGoals = [{ type: "reach_counter", counter: "score", value: 2 }];
    const loseGoals = [{ type: "reach_counter", counter: "score", value: 2 }];
    expect(last(run(fresh({ rules, winGoals, loseGoals }), idle(1))).outcome).toBe(1);
  });

  it("takes the first goal met in recipe order across the win goals", () => {
    const winGoals = [
      { type: "survive", frames: 9 },
      { type: "survive", frames: 2 },
    ];
    const states = run(fresh({ winGoals }), idle(3));
    expect(at(states, 1).outcome).toBe(0);
    expect(at(states, 2).outcome).toBe(1);
  });
});

describe("the frozen state after an outcome", () => {
  const rules = [
    rule("go", timer(2, false), [WIN]),
    rule("count", timer(1, true), [addCounter("score", 1)]),
    rule("press", { type: "button_pressed", button: "a" }, [addCounter("aux", 1)]),
  ];

  it("keeps the state of the frame that set the outcome", () => {
    const states = run(fresh({ rules }), idle(2));
    expect(last(states).outcome).toBe(1);
    expect(last(states).frame).toBe(2);
  });

  it("returns an equal state for every later step, whatever the buttons", () => {
    const won = last(run(fresh({ rules }), idle(2)));
    const copy = structuredClone(won);
    let current = won;
    for (const mask of [0, BUTTON.a, BUTTON.a | BUTTON.b, 255, -1, Number.NaN]) {
      const result = stepGame(current, mask);
      expect(result.state).toEqual(copy);
      expect(hashGameState(result.state)).toBe(hashGameState(copy));
      current = result.state;
    }
    expect(won).toEqual(copy);
  });

  it("freezes after a lose outcome too", () => {
    const lost = last(run(fresh({ rules: [rule("go", gameStart, [LOSE])] }), idle(1)));
    const next = stepGame(lost, BUTTON.a).state;
    expect(next).toEqual(lost);
    expect(next.frame).toBe(1);
  });

  it("freezes after an outcome set by a goal", () => {
    const won = last(run(fresh({ winGoals: [{ type: "survive", frames: 3 }] }), idle(3)));
    expect(won.outcome).toBe(1);
    expect(stepGame(won, 0).state).toEqual(won);
  });
});

describe("change_level", () => {
  it("starts the named level at the end of the frame, with the level frame reset", () => {
    const rules = [
      rule("go", gameStart, [changeLevel("level_three"), setFlag("left", true)], {
        type: "flag_is",
        flag: "left",
        value: false,
      }),
    ];
    const states = run(fresh({ rules }), idle(2));
    expect(at(states, 1).levelIndex).toBe(2);
    expect(at(states, 1).levelFrame).toBe(0);
    expect(at(states, 1).frame).toBe(1);
    expect(at(states, 2).levelFrame).toBe(1);
    expect(at(states, 2).frame).toBe(2);
  });

  it("puts the player at the new level's start and clears the old level's entities", () => {
    const rules = [rule("go", timer(2, false), [changeLevel("level_two")])];
    const start = fresh({ rules });
    start.entities.push(coinAt(0));
    start.nextIndex = 1;
    const state = last(run(start, idle(2)));
    expect(state.levelIndex).toBe(1);
    expect(state.player.x).toBe(3 * TILE);
    expect(state.player.y).toBe(2 * TILE);
    expect(state.entities).toEqual([]);
  });

  it("keeps counters, flags, inventory, health, abilities, and gravity", () => {
    const rules = [
      rule("go", gameStart, [
        addCounter("score", 7),
        addCounter("aux", 2),
        setFlag("keep", true),
        changeHealth(-1),
        { type: "set_gravity", gravity: 16 },
        { type: "toggle_ability", ability: "phase", on: true },
        changeLevel("level_two"),
      ]),
    ];
    const start = fresh({ rules, startingItems: ["brass_key"] });
    const inventory = start.inventory.slice();
    expect(inventory).toHaveLength(1);
    const state = last(run(start, idle(1)));
    expect(state.levelIndex).toBe(1);
    expect(score(state)).toBe(7);
    expect(aux(state)).toBe(2);
    expect(flag(state, "keep")).toBe(1);
    expect(state.playerHealth).toBe(2);
    expect(state.gravity).toBe(16);
    expect(state.abilityMask).toBe(
      (1 << ABILITIES.indexOf("dash")) | (1 << ABILITIES.indexOf("phase")),
    );
    expect(state.inventory).toEqual(inventory);
  });

  it("applies only the first change_level of one rule", () => {
    const rules = [rule("go", gameStart, [changeLevel("level_two"), changeLevel("level_three")])];
    expect(last(run(fresh({ rules }), idle(1))).levelIndex).toBe(1);
  });

  it("applies only the first change_level across rules, in queue order", () => {
    const rules = [
      rule("a", gameStart, [changeLevel("level_three")]),
      rule("b", gameStart, [changeLevel("level_two")]),
    ];
    expect(last(run(fresh({ rules }), idle(1))).levelIndex).toBe(2);
  });

  it("carries the previous button mask across the level start, so a held button does not fire again", () => {
    const rules = [
      rule("press", { type: "button_pressed", button: "a" }, [addCounter("score", 1)]),
      rule("go", timer(2, false), [changeLevel("level_two"), setFlag("left", true)], {
        type: "flag_is",
        flag: "left",
        value: false,
      }),
    ];
    const a = BUTTON.a;
    const states = run(fresh({ rules }), [a, a, a, a, a]);
    expect(last(states).levelIndex).toBe(1);
    expect(score(last(states))).toBe(1);
  });

  it("keeps the other levels' rules in play: rules are global to the recipe", () => {
    const rules = [
      rule("go", timer(1, false), [changeLevel("level_two"), setFlag("left", true)], {
        type: "flag_is",
        flag: "left",
        value: false,
      }),
      rule("later", timer(2, false), [addCounter("score", 4)]),
    ];
    const states = run(fresh({ rules }), idle(3));
    expect(last(states).levelIndex).toBe(1);
    // The level frame restarted in level two, so its second frame is step 3.
    expect(score(at(states, 2))).toBe(0);
    expect(score(at(states, 3))).toBe(4);
  });
});
