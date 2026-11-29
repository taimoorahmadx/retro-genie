// Pins the entity actions (spawn, destroy, set_velocity, teleport) and the spawner tick. Hand-built
// recipes; entities are placed straight into the state. Positions are fixed-point (256 units per
// pixel, 8 pixels per tile). Actions apply in the frame their rule fires, and an entity they move
// or create first moves on the next frame, because the entity movement phase runs before the rules.
// Spec: game-schema-and-template-system, task 5.4. Requirements 8.5, 8.11, 11.2.
import { rngInt } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import {
  at,
  def,
  defIndex,
  fresh,
  gameStart,
  idle,
  lastOf,
  mask,
  mustHave,
  ofDef,
  PX,
  pressed,
  put,
  rule,
  selDef,
  selEvent,
  selPlayer,
  trace,
} from "./entity-test-kit";
import { stepGame } from "./step";

const crate = def("crate", "enemy", "neutral", { health: 3 });
const spawn = (defId: string, x: number, y: number, spreadX = 0) => ({
  type: "spawn",
  def: defId,
  x,
  y,
  spreadX,
});
const spawner = (extra: Record<string, unknown> = {}) => ({
  id: "sp",
  def: "crate",
  startFrames: 1,
  everyFrames: 1,
  x: 3,
  y: 4,
  spreadX: 0,
  maxAlive: 5,
  ...extra,
});
const run = (start: ReturnType<typeof fresh>, frames: number) => lastOf(trace(start, idle(frames)));

// ===================================================================================
describe("spawn action (R8.5, R8.11)", () => {
  it("creates the entity at the tile position with the next spawn index and the definition's health", () => {
    const start = fresh(
      { defs: [crate], rules: [rule("make", gameStart, [spawn("crate", 4, 5)])] },
      777,
    );
    const end = run(start, 1);
    expect(end.entities).toHaveLength(1);
    const entity = mustHave(end, 0);
    expect(entity.def).toBe(defIndex(start, "crate"));
    expect(entity.x).toBe(32 * PX);
    expect(entity.y).toBe(40 * PX);
    expect(entity.vx).toBe(0);
    expect(entity.vy).toBe(0);
    expect(entity.hp).toBe(3);
    expect(entity.owner).toBe(0);
    expect(end.nextIndex).toBe(1);
    // spreadX 0 draws no number.
    expect(end.rng).toBe(777);
  });

  it("gives indices in the order the spawns apply", () => {
    const start = fresh({
      defs: [crate, def("pip", "enemy", "neutral")],
      rules: [
        rule("first", gameStart, [spawn("crate", 1, 1), spawn("pip", 2, 2)]),
        rule("second", gameStart, [spawn("pip", 3, 3)]),
      ],
    });
    const end = run(start, 1);
    expect(end.entities.map((entity) => entity.index)).toEqual([0, 1, 2]);
    expect(end.entities.map((entity) => entity.def)).toEqual([
      defIndex(start, "crate"),
      defIndex(start, "pip"),
      defIndex(start, "pip"),
    ]);
    expect(mustHave(end, 2).x).toBe(24 * PX);
  });

  it("adds a random whole-tile offset from 0 to spreadX drawn from the PRNG", () => {
    const seed = 99;
    const start = fresh(
      { defs: [crate], rules: [rule("make", gameStart, [spawn("crate", 4, 5, 3)])] },
      seed,
    );
    const [offset, next] = rngInt(seed, 4);
    const end = run(start, 1);
    expect(mustHave(end, 0).x).toBe((4 + offset) * 8 * PX);
    expect(end.rng).toBe(next);
  });

  it("never reuses a spawn index after an entity is destroyed", () => {
    const start = fresh({
      defs: [crate],
      rules: [
        rule("make", gameStart, [spawn("crate", 4, 5)]),
        rule("pop", pressed("a"), [{ type: "destroy", target: selDef("crate") }]),
        rule("again", pressed("b"), [spawn("crate", 4, 5)]),
      ],
    });
    const states = trace(start, [0, mask("a"), mask("b")]);
    expect(at(states, 1).entities.map((entity) => entity.index)).toEqual([0]);
    expect(at(states, 2).entities).toHaveLength(0);
    expect(at(states, 3).entities.map((entity) => entity.index)).toEqual([1]);
    expect(at(states, 3).nextIndex).toBe(2);
  });

  it("skips a spawn that would pass the live entity limit", () => {
    const full = fresh({
      defs: [crate, def("filler", "enemy", "neutral")],
      rules: [rule("make", gameStart, [spawn("crate", 4, 5)])],
    });
    for (let i = 0; i < 64; i++) put(full, "filler", 60, 60);
    const end = run(full, 3);
    expect(end.entities).toHaveLength(64);
    expect(ofDef(end, "crate")).toHaveLength(0);

    const nearly = fresh({
      defs: [crate, def("filler", "enemy", "neutral")],
      rules: [rule("make", gameStart, [spawn("crate", 4, 5), spawn("crate", 5, 5)])],
    });
    for (let i = 0; i < 63; i++) put(nearly, "filler", 60, 60);
    const end2 = run(nearly, 3);
    expect(end2.entities).toHaveLength(64);
    expect(ofDef(end2, "crate")).toHaveLength(1);
  });
});

// ===================================================================================
describe("destroy action (R8.5, R8.11)", () => {
  it("removes every live entity of a definition, and no other", () => {
    const start = fresh({
      defs: [crate, def("pip", "enemy", "neutral")],
      rules: [rule("pop", pressed("a"), [{ type: "destroy", target: selDef("crate") }])],
    });
    put(start, "crate", 60, 60);
    put(start, "pip", 70, 60);
    put(start, "crate", 80, 60);
    const end = lastOf(trace(start, [mask("a")]));
    expect(end.entities).toHaveLength(1);
    expect(end.entities[0]?.def).toBe(defIndex(start, "pip"));
  });

  it("does nothing when no entity matches the selector", () => {
    const start = fresh({
      defs: [crate],
      rules: [rule("none", gameStart, [{ type: "destroy", target: selDef("crate") }])],
    });
    expect(run(start, 3).entities).toHaveLength(0);
  });

  it("leaves entities alone when event_entity has no event to point at", () => {
    const start = fresh({
      defs: [crate],
      rules: [rule("lonely", gameStart, [{ type: "destroy", target: selEvent }])],
    });
    put(start, "crate", 60, 60);
    expect(run(start, 3).entities).toHaveLength(1);
  });

  it("does not remove the player", () => {
    const start = fresh({
      defs: [crate],
      rules: [rule("aim", gameStart, [{ type: "destroy", target: selPlayer }])],
    });
    put(start, "crate", 60, 60);
    const end = run(start, 3);
    expect(end.entities).toHaveLength(1);
    expect(end.playerHealth).toBe(5);
  });
});

// ===================================================================================
describe("set_velocity action", () => {
  it("sets the entity's velocity, and it moves from the next frame and keeps moving", () => {
    const start = fresh({
      defs: [def("slider", "enemy", "neutral")],
      rules: [
        rule("push", pressed("a"), [
          { type: "set_velocity", target: selDef("slider"), vx: 300, vy: -100 },
        ]),
      ],
    });
    put(start, "slider", 60, 60);
    const states = trace(start, [mask("a"), 0, 0]);
    const first = mustHave(at(states, 1), 0);
    expect(first.vx).toBe(300);
    expect(first.vy).toBe(-100);
    expect(first.x).toBe(60 * PX);
    expect(first.y).toBe(60 * PX);
    expect(mustHave(at(states, 2), 0).x).toBe(60 * PX + 300);
    expect(mustHave(at(states, 2), 0).y).toBe(60 * PX - 100);
    expect(mustHave(at(states, 3), 0).x).toBe(60 * PX + 600);
    expect(mustHave(at(states, 3), 0).y).toBe(60 * PX - 200);
  });

  it("does nothing when no entity matches", () => {
    const start = fresh({
      defs: [crate],
      rules: [
        rule("push", gameStart, [
          { type: "set_velocity", target: selDef("crate"), vx: 300, vy: 0 },
        ]),
      ],
    });
    expect(run(start, 3).entities).toHaveLength(0);
  });
});

// ===================================================================================
describe("teleport action", () => {
  it("moves an entity to a tile position at once", () => {
    const start = fresh({
      defs: [crate],
      rules: [
        rule("warp", pressed("a"), [{ type: "teleport", target: selDef("crate"), x: 6, y: 7 }]),
      ],
    });
    put(start, "crate", 60, 60);
    const end = lastOf(trace(start, [mask("a")]));
    expect(mustHave(end, 0).x).toBe(48 * PX);
    expect(mustHave(end, 0).y).toBe(56 * PX);
  });

  // Regression for the GS-P5 counterexample: a teleport past the level edge left an entity outside.
  it("removes an entity that is teleported wholly outside the level", () => {
    const start = fresh({
      defs: [crate],
      rules: [
        rule("warp", pressed("a"), [{ type: "teleport", target: selDef("crate"), x: 120, y: 120 }]),
      ],
    });
    put(start, "crate", 60, 60);
    const end = lastOf(trace(start, [mask("a")]));
    expect(end.entities).toHaveLength(0);
  });

  it("moves the player to a tile position at once", () => {
    const start = fresh({
      rules: [rule("warp", pressed("a"), [{ type: "teleport", target: selPlayer, x: 10, y: 5 }])],
    });
    const states = trace(start, [mask("a"), 0, 0]);
    expect(at(states, 1).player.x).toBe(80 * PX);
    expect(at(states, 1).player.y).toBe(40 * PX);
    expect(at(states, 3).player.x).toBe(80 * PX);
    expect(at(states, 3).player.y).toBe(40 * PX);
  });
});

// ===================================================================================
describe("spawner tick (R11.2)", () => {
  it("spawns at startFrames and then every everyFrames, at its tile position", () => {
    const start = fresh(
      { defs: [crate], spawners: [spawner({ startFrames: 10, everyFrames: 5, maxAlive: 10 })] },
      777,
    );
    const states = trace(start, idle(20));
    const counts = states.map((state) => state.entities.length);
    expect(counts.slice(0, 10)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(counts[10]).toBe(1);
    expect(counts[14]).toBe(1);
    expect(counts[15]).toBe(2);
    expect(counts[19]).toBe(2);
    expect(counts[20]).toBe(3);
    const entity = mustHave(lastOf(states), 0);
    expect(entity.x).toBe(24 * PX);
    expect(entity.y).toBe(32 * PX);
    expect(entity.def).toBe(defIndex(start, "crate"));
    // spreadX 0 draws no number.
    expect(lastOf(states).rng).toBe(777);
  });

  it("first spawns in level frame 1 when startFrames is 1", () => {
    const start = fresh({
      defs: [crate],
      spawners: [spawner({ startFrames: 1, everyFrames: 3, maxAlive: 10 })],
    });
    const counts = trace(start, idle(7)).map((state) => state.entities.length);
    expect(counts).toEqual([0, 1, 1, 1, 2, 2, 2, 3]);
  });

  it("with startFrames 0 spawns at the multiples of everyFrames", () => {
    const start = fresh({
      defs: [crate],
      spawners: [spawner({ startFrames: 0, everyFrames: 3, maxAlive: 10 })],
    });
    const counts = trace(start, idle(9)).map((state) => state.entities.length);
    expect(counts).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2, 3]);
  });

  it("stops at maxAlive and spawns again when one of its entities is gone", () => {
    const start = fresh({ defs: [crate], spawners: [spawner({ maxAlive: 2 })] });
    let state = run(start, 10);
    expect(state.entities).toHaveLength(2);
    state.entities.pop();
    state = stepGame(state, 0).state;
    expect(state.entities).toHaveLength(2);
  });

  it("counts only live entities of its own definition toward maxAlive", () => {
    const start = fresh({
      defs: [crate, def("pip", "enemy", "neutral")],
      spawners: [spawner({ maxAlive: 1 })],
    });
    for (let i = 0; i < 5; i++) put(start, "pip", 100, 100);
    const end = run(start, 5);
    expect(ofDef(end, "crate")).toHaveLength(1);
    expect(ofDef(end, "pip")).toHaveLength(5);
  });

  it("adds a random whole-tile offset from 0 to spreadX, drawing one number per spawn", () => {
    const seed = 99;
    const start = fresh(
      { defs: [crate], spawners: [spawner({ x: 2, spreadX: 3, maxAlive: 5 })] },
      seed,
    );
    let rng = seed;
    const offsets: number[] = [];
    for (let i = 0; i < 5; i++) {
      const [offset, next] = rngInt(rng, 4);
      offsets.push(offset);
      rng = next;
    }
    const states = trace(start, idle(9));
    for (let i = 0; i < 5; i++) {
      expect(mustHave(at(states, i + 1), i).x).toBe((2 + (offsets[i] ?? 0)) * 8 * PX);
    }
    // After maxAlive is reached no more numbers are drawn.
    expect(at(states, 5).rng).toBe(rng);
    expect(at(states, 9).rng).toBe(rng);
    expect(at(states, 9).entities).toHaveLength(5);
  });

  it("runs several spawners in recipe order, so their entities get ascending indices", () => {
    const start = fresh({
      defs: [crate, def("pip", "enemy", "neutral")],
      spawners: [
        spawner({ id: "one", def: "pip", maxAlive: 1 }),
        spawner({ id: "two", def: "crate", maxAlive: 1, x: 6 }),
      ],
    });
    const end = run(start, 1);
    expect(end.entities.map((entity) => entity.index)).toEqual([0, 1]);
    expect(end.entities.map((entity) => entity.def)).toEqual([
      defIndex(start, "pip"),
      defIndex(start, "crate"),
    ]);
  });

  it("skips a spawn past the live entity limit", () => {
    const start = fresh({
      defs: [crate, def("filler", "enemy", "neutral")],
      spawners: [spawner({ maxAlive: 64 })],
    });
    for (let i = 0; i < 64; i++) put(start, "filler", 100, 100);
    const end = run(start, 5);
    expect(end.entities).toHaveLength(64);
    expect(ofDef(end, "crate")).toHaveLength(0);
  });

  it("only ever hands out increasing spawn indices, and never reuses one", () => {
    const start = fresh({
      defs: [def("spark", "enemy", "neutral", { behaviors: [{ type: "lifetime", frames: 3 }] })],
      spawners: [
        spawner({ def: "spark", startFrames: 1, everyFrames: 2, x: 5, y: 5, maxAlive: 3 }),
      ],
    });
    const states = trace(start, idle(40));
    const seen = new Set<number>();
    const gone = new Set<number>();
    let previous: number[] = [];
    let previousNext = 0;
    for (const state of states) {
      const indices = state.entities.map((entity) => entity.index);
      expect([...indices].sort((a, b) => a - b)).toEqual(indices);
      expect(new Set(indices).size).toBe(indices.length);
      for (const index of indices) {
        expect(gone.has(index)).toBe(false);
        expect(index).toBeLessThan(state.nextIndex);
        seen.add(index);
      }
      for (const index of previous) if (!indices.includes(index)) gone.add(index);
      expect(state.nextIndex).toBeGreaterThanOrEqual(previousNext);
      previous = indices;
      previousNext = state.nextIndex;
    }
    expect(seen.size).toBeGreaterThanOrEqual(10);
  });
});
