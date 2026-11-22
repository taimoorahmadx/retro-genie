// Pins entity movement: the eight behaviors, entity gravity, blockers and ghosts, removal outside
// the level, and wrap. Hand-built recipes; entities are placed straight into the state, so the
// tests do not depend on how placements become entities. Positions are fixed-point (256 units per
// pixel). Where a blocked move reverses direction, the design does not say whether the reversing
// frame also moves, so those tests allow a one pixel window and pin the flush position exactly.
// Spec: game-schema-and-template-system, task 5.4. Requirements 8.5, 10.1 to 10.7.
import { rngInt } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import {
  at,
  build as buildRecipe,
  byIndex,
  column,
  def,
  fresh,
  HEIGHT_PX,
  hold,
  idle,
  lastOf,
  mask,
  mustHave,
  ofDef,
  PX,
  placePlayer,
  put,
  row,
  thickFloor,
  trace,
  WIDTH_PX,
} from "./entity-test-kit";
import { createGame, EVENT_REMOVED, hashGameState } from "./state";
import { stepGame } from "./step";

const drift = (vx: number, vy: number) => ({ type: "drift", vx, vy });
const patrol = (axis: "x" | "y", speed: number, ledgeTurn = false) => ({
  type: "patrol",
  axis,
  speed,
  ledgeTurn,
});
const seek = (target: Record<string, unknown>, speed: number) => ({ type: "seek", target, speed });
const flee = (target: Record<string, unknown>, speed: number) => ({ type: "flee", target, speed });
const player = { match: "player" } as const;
const kind = (value: string) => ({ match: "kind", kind: value });
const defMatch = (value: string) => ({ match: "def", def: value });

// ===================================================================================
describe("drift (R10.1, R10.2)", () => {
  it("sets the velocity every frame, so the position is exact after N frames", () => {
    const start = fresh({
      defs: [def("drifter", "enemy", "neutral", { behaviors: [drift(128, -64)] })],
    });
    put(start, "drifter", 40, 100);
    const states = trace(start, idle(10));
    for (let n = 1; n <= 10; n++) {
      const entity = mustHave(at(states, n), 0);
      expect(entity.x).toBe(40 * PX + 128 * n);
      expect(entity.y).toBe(100 * PX - 64 * n);
    }
  });

  it("is stopped flush by a solid tile, and the blocked axis stays stopped", () => {
    const start = fresh({
      solid: column(8, 0, 19),
      defs: [def("drifter", "enemy", "neutral", { behaviors: [drift(512, 0)] })],
    });
    put(start, "drifter", 40, 60);
    const states = trace(start, idle(20));
    for (let n = 1; n <= 8; n++) expect(mustHave(at(states, n), 0).x).toBe((40 + 2 * n) * PX);
    for (let n = 8; n <= 20; n++) {
      const entity = mustHave(at(states, n), 0);
      expect(entity.x).toBe(56 * PX);
      expect(entity.y).toBe(60 * PX);
    }
  });

  it("is stopped flush by a solid entity", () => {
    const start = fresh({
      defs: [
        def("drifter", "enemy", "neutral", { behaviors: [drift(512, 0)] }),
        def("crate", "wall", "solid"),
      ],
    });
    put(start, "drifter", 40, 60);
    put(start, "crate", 64, 60);
    const states = trace(start, idle(20));
    expect(mustHave(lastOf(states), 0).x).toBe(56 * PX);
    expect(mustHave(lastOf(states), 1).x).toBe(64 * PX);
  });

  it("is not stopped by the level edge, only removed once wholly outside", () => {
    const start = fresh({
      defs: [def("drifter", "enemy", "neutral", { behaviors: [drift(256, 0)] })],
    });
    put(start, "drifter", 116, 60);
    const states = trace(start, idle(6));
    expect(mustHave(at(states, 6), 0).x).toBe(122 * PX);
  });

  it("lets a later behavior replace an earlier one on the axis it sets, and only that axis", () => {
    const start = fresh({
      defs: [def("mixed", "enemy", "neutral", { behaviors: [drift(512, 512), patrol("x", 256)] })],
    });
    put(start, "mixed", 20, 20);
    const states = trace(start, idle(10));
    for (let n = 1; n <= 10; n++) {
      const entity = mustHave(at(states, n), 0);
      expect(entity.x).toBe(20 * PX + 256 * n);
      expect(entity.y).toBe(20 * PX + 512 * n);
    }
  });

  it("keeps an entity with no behavior still, and counts its age", () => {
    const start = fresh({ defs: [def("rock", "enemy", "neutral")] });
    put(start, "rock", 60, 60);
    const states = trace(start, idle(5));
    const entity = mustHave(lastOf(states), 0);
    expect(entity.x).toBe(60 * PX);
    expect(entity.y).toBe(60 * PX);
    expect(entity.age).toBe(5);
  });
});

// ===================================================================================
describe("entity gravity (R10.5)", () => {
  it("adds world gravity to vy every frame and moves by the new vy", () => {
    const start = fresh({
      gravity: 32,
      defs: [def("faller", "enemy", "neutral", { gravity: true })],
    });
    put(start, "faller", 60, 0);
    const states = trace(start, idle(10));
    for (let n = 1; n <= 10; n++) {
      const entity = mustHave(at(states, n), 0);
      expect(entity.vy).toBe(32 * n);
      expect(entity.y).toBe(16 * n * (n + 1));
    }
  });

  it("lands flush on a solid tile and stays there", () => {
    const start = fresh({
      gravity: 32,
      solid: thickFloor(),
      defs: [def("faller", "enemy", "neutral", { gravity: true })],
    });
    put(start, "faller", 60, 0);
    const states = trace(start, idle(60));
    for (const state of states) {
      expect(mustHave(state, 0).y + 8 * PX).toBeLessThanOrEqual(160 * PX);
    }
    expect(mustHave(lastOf(states), 0).y).toBe(152 * PX);
  });

  it("clamps vy to the velocity range", () => {
    const start = fresh({
      gravity: 128,
      defs: [def("faller", "enemy", "neutral", { gravity: true })],
    });
    put(start, "faller", 60, 0);
    const states = trace(start, idle(30));
    expect(mustHave(at(states, 15), 0).vy).toBe(1920);
    for (let n = 16; n <= 30; n++) expect(mustHave(at(states, n), 0).vy).toBe(2048);
  });

  it("does not fall when the entity gravity flag is false", () => {
    const start = fresh({ gravity: 32, defs: [def("floater", "enemy", "neutral")] });
    put(start, "floater", 60, 20);
    expect(mustHave(lastOf(trace(start, idle(20))), 0).y).toBe(20 * PX);
  });

  it("does not fall when world gravity is 0", () => {
    const start = fresh({
      gravity: 0,
      defs: [def("faller", "enemy", "neutral", { gravity: true })],
    });
    put(start, "faller", 60, 20);
    expect(mustHave(lastOf(trace(start, idle(20))), 0).y).toBe(20 * PX);
  });
});

// ===================================================================================
describe("patrol (R10.1, R10.5)", () => {
  it("moves along x at its speed, starting in the positive direction", () => {
    const start = fresh({
      defs: [def("walker", "enemy", "neutral", { behaviors: [patrol("x", 256)] })],
    });
    put(start, "walker", 20, 60);
    const states = trace(start, idle(12));
    for (let n = 1; n <= 12; n++) {
      const entity = mustHave(at(states, n), 0);
      expect(entity.x).toBe(20 * PX + 256 * n);
      expect(entity.y).toBe(60 * PX);
    }
  });

  it("moves along y at its speed", () => {
    const start = fresh({
      defs: [def("walker", "enemy", "neutral", { behaviors: [patrol("y", 128)] })],
    });
    put(start, "walker", 60, 20);
    const states = trace(start, idle(12));
    for (let n = 1; n <= 12; n++) {
      const entity = mustHave(at(states, n), 0);
      expect(entity.y).toBe(20 * PX + 128 * n);
      expect(entity.x).toBe(60 * PX);
    }
  });

  it("reaches the flush position next to a solid tile and then turns back", () => {
    const start = fresh({
      solid: column(8, 0, 19),
      defs: [def("walker", "enemy", "neutral", { behaviors: [patrol("x", 256)] })],
    });
    put(start, "walker", 40, 60);
    const states = trace(start, idle(36));
    const xs = states.slice(1).map((state) => mustHave(state, 0).x);
    for (let n = 1; n <= 16; n++) expect(xs[n - 1]).toBe((40 + n) * PX);
    expect(Math.max(...xs)).toBe(56 * PX);
    // Turned back: a few frames later it is a few pixels left of the flush position.
    expect(xs[19]).toBeGreaterThanOrEqual(52 * PX);
    expect(xs[19]).toBeLessThanOrEqual(53 * PX);
    expect(mustHave(lastOf(states), 0).x).toBeLessThan(40 * PX);
  });

  it("turns at the level edge and is never removed", () => {
    const start = fresh({
      defs: [def("walker", "enemy", "neutral", { behaviors: [patrol("x", 256)] })],
    });
    put(start, "walker", 100, 60);
    const states = trace(start, idle(400));
    for (const state of states) expect(byIndex(state, 0)).toBeDefined();
    const xs = states.map((state) => mustHave(state, 0).x);
    const peak = Math.max(...xs);
    expect(peak).toBeLessThanOrEqual(WIDTH_PX * PX);
    expect(xs.some((x, n) => n > xs.indexOf(peak) && x < peak - 8 * PX)).toBe(true);
  });

  it("with ledgeTurn stays on a platform, and without it walks off", () => {
    const platform = row(20, 4, 9);
    const walker = (ledgeTurn: boolean) =>
      fresh({
        gravity: 32,
        solid: platform,
        defs: [
          def("walker", "enemy", "neutral", {
            gravity: true,
            behaviors: [patrol("x", 256, ledgeTurn)],
          }),
        ],
      });

    const careful = walker(true);
    put(careful, "walker", 40, 152);
    const safe = trace(careful, idle(200));
    for (const state of safe.slice(1)) {
      const entity = mustHave(state, 0);
      expect(entity.y).toBe(152 * PX);
      expect(entity.x).toBeLessThan(80 * PX);
    }
    const xs = safe.map((state) => mustHave(state, 0).x);
    const peak = Math.max(...xs);
    expect(peak).toBeGreaterThan(40 * PX);
    expect(xs.some((x, n) => n > xs.indexOf(peak) && x < peak)).toBe(true);

    const careless = walker(false);
    put(careless, "walker", 40, 152);
    const fell = trace(careless, idle(200));
    expect(
      fell.some((state) => {
        const entity = byIndex(state, 0);
        return entity === undefined || entity.y > 152 * PX;
      }),
    ).toBe(true);
  });
});

// ===================================================================================
describe("wander (R10.4, R10.5)", () => {
  const SEED = 12345;

  // The expected walk for entities that draw every frame, in spawn order, from the console PRNG.
  function walk(
    seed: number,
    starts: readonly { x: number; y: number }[],
    steps: number,
    gravity: boolean,
  ) {
    let rng = seed;
    const pos = starts.map((start) => ({ ...start }));
    const frames: { positions: { x: number; y: number }[]; rng: number }[] = [];
    const draws: number[] = [];
    for (let n = 0; n < steps; n++) {
      for (const p of pos) {
        const [d, next] = rngInt(rng, 5);
        rng = next;
        draws.push(d);
        if (d === 1) p.x -= 256;
        else if (d === 2) p.x += 256;
        else if (d === 3 && !gravity) p.y -= 256;
        else if (d === 4 && !gravity) p.y += 256;
      }
      frames.push({ positions: pos.map((p) => ({ ...p })), rng });
    }
    return { frames, draws };
  }

  it("draws rngInt(5) from the game PRNG each time and moves 0 stand, 1 left, 2 right, 3 up, 4 down", () => {
    const start = fresh(
      {
        defs: [
          def("drunk", "enemy", "neutral", {
            behaviors: [{ type: "wander", speed: 256, everyFrames: 1 }],
          }),
        ],
      },
      SEED,
    );
    put(start, "drunk", 60, 60);
    const expected = walk(SEED, [{ x: 60 * PX, y: 60 * PX }], 40, false);
    expect(expected.draws.some((d) => d === 3 || d === 4)).toBe(true);
    const states = trace(start, idle(40));
    for (let n = 1; n <= 40; n++) {
      const state = at(states, n);
      const frame = expected.frames[n - 1];
      const entity = mustHave(state, 0);
      expect({ x: entity.x, y: entity.y }).toEqual(frame?.positions[0]);
      expect(state.rng).toBe(frame?.rng);
    }
  });

  it("treats up and down as stand when the entity has gravity (world gravity 0 here)", () => {
    const start = fresh(
      {
        defs: [
          def("drunk", "enemy", "neutral", {
            gravity: true,
            behaviors: [{ type: "wander", speed: 256, everyFrames: 1 }],
          }),
        ],
      },
      SEED,
    );
    put(start, "drunk", 60, 60);
    const expected = walk(SEED, [{ x: 60 * PX, y: 60 * PX }], 40, true);
    expect(expected.draws.some((d) => d === 3 || d === 4)).toBe(true);
    const states = trace(start, idle(40));
    for (let n = 1; n <= 40; n++) {
      const entity = mustHave(at(states, n), 0);
      expect({ x: entity.x, y: entity.y }).toEqual(expected.frames[n - 1]?.positions[0]);
      expect(entity.y).toBe(60 * PX);
    }
  });

  it("draws for several wanderers in ascending spawn order", () => {
    const start = fresh(
      {
        defs: [
          def("drunk", "enemy", "neutral", {
            behaviors: [{ type: "wander", speed: 256, everyFrames: 1 }],
          }),
        ],
      },
      SEED,
    );
    put(start, "drunk", 40, 60);
    put(start, "drunk", 90, 100);
    const expected = walk(
      SEED,
      [
        { x: 40 * PX, y: 60 * PX },
        { x: 90 * PX, y: 100 * PX },
      ],
      20,
      false,
    );
    const states = trace(start, idle(20));
    for (let n = 1; n <= 20; n++) {
      const state = at(states, n);
      const frame = expected.frames[n - 1];
      expect({ x: mustHave(state, 0).x, y: mustHave(state, 0).y }).toEqual(frame?.positions[0]);
      expect({ x: mustHave(state, 1).x, y: mustHave(state, 1).y }).toEqual(frame?.positions[1]);
      expect(state.rng).toBe(frame?.rng);
    }
  });

  it("draws once per everyFrames of the entity's age", () => {
    const start = fresh(
      {
        defs: [
          def("slow", "enemy", "neutral", {
            behaviors: [{ type: "wander", speed: 256, everyFrames: 3 }],
          }),
        ],
      },
      SEED,
    );
    put(start, "slow", 60, 60);
    let rng = SEED;
    for (let draw = 0; draw < 2; draw++) rng = rngInt(rng, 5)[1];
    expect(lastOf(trace(start, idle(6))).rng).toBe(rng);
  });

  it("draws nothing for entities that do not wander", () => {
    const start = fresh({ defs: [def("rock", "enemy", "neutral")] }, SEED);
    put(start, "rock", 60, 60);
    expect(lastOf(trace(start, idle(10))).rng).toBe(SEED);
  });
});

// ===================================================================================
describe("seek and flee (R10.3, R10.5)", () => {
  const stalker = (behavior: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    def("stalker", "enemy", "neutral", { behaviors: [behavior], ...extra });
  const xyPx = (state: ReturnType<typeof fresh>, index: number) => {
    const entity = mustHave(state, index);
    return [entity.x / PX, entity.y / PX];
  };

  it("seek moves toward the player along the axis of larger distance, ties pick x, never overshoots", () => {
    const start = fresh({ defs: [stalker(seek(player, 512))] });
    placePlayer(start, 16, 16);
    put(start, "stalker", 19, 19);
    const states = trace(start, idle(6));
    expect(xyPx(at(states, 1), 0)).toEqual([17, 19]);
    expect(xyPx(at(states, 2), 0)).toEqual([17, 17]);
    expect(xyPx(at(states, 3), 0)).toEqual([16, 17]);
    expect(xyPx(at(states, 4), 0)).toEqual([16, 16]);
    expect(xyPx(at(states, 5), 0)).toEqual([16, 16]);
    expect(xyPx(at(states, 6), 0)).toEqual([16, 16]);
  });

  it("seek moves toward a target on the positive side too", () => {
    const start = fresh({ defs: [stalker(seek(player, 256))] });
    placePlayer(start, 100, 40);
    put(start, "stalker", 60, 40);
    const states = trace(start, idle(5));
    expect(xyPx(at(states, 5), 0)).toEqual([65, 40]);
  });

  it("seek picks the nearest target by Manhattan distance, not straight-line distance", () => {
    const start = fresh({
      defs: [stalker(seek(defMatch("prey"), 256)), def("prey", "item", "neutral")],
    });
    // Manhattan: A is 30 away, B is 40 away. Straight-line: B is nearer. The seeker must go to A.
    put(start, "stalker", 50, 60);
    put(start, "prey", 80, 60);
    put(start, "prey", 30, 40);
    const states = trace(start, idle(3));
    expect(xyPx(at(states, 3), 0)).toEqual([53, 60]);
  });

  it("seek breaks a tie by the lowest spawn index", () => {
    const left = fresh({
      defs: [stalker(seek(defMatch("prey"), 256)), def("prey", "item", "neutral")],
    });
    put(left, "stalker", 50, 60);
    put(left, "prey", 30, 60);
    put(left, "prey", 70, 60);
    expect(xyPx(lastOf(trace(left, idle(3))), 0)).toEqual([47, 60]);

    const right = fresh({
      defs: [stalker(seek(defMatch("prey"), 256)), def("prey", "item", "neutral")],
    });
    put(right, "stalker", 50, 60);
    put(right, "prey", 70, 60);
    put(right, "prey", 30, 60);
    expect(xyPx(lastOf(trace(right, idle(3))), 0)).toEqual([53, 60]);
  });

  it("seek can target a kind of entity", () => {
    const start = fresh({
      defs: [stalker(seek(kind("coin"), 256)), def("gem", "coin", "neutral")],
    });
    put(start, "stalker", 50, 60);
    put(start, "gem", 50, 100);
    expect(xyPx(lastOf(trace(start, idle(4))), 0)).toEqual([50, 64]);
  });

  it("seek leaves the entity still when there is no target", () => {
    const start = fresh({
      defs: [stalker(seek(defMatch("prey"), 256)), def("prey", "item", "neutral")],
    });
    put(start, "stalker", 50, 60);
    const states = trace(start, idle(10));
    expect(xyPx(lastOf(states), 0)).toEqual([50, 60]);
  });

  it("seek with the gravity flag acts on x only", () => {
    const start = fresh({ defs: [stalker(seek(player, 256), { gravity: true })] });
    placePlayer(start, 20, 10);
    put(start, "stalker", 100, 100);
    const states = trace(start, idle(5));
    // The vertical distance (90) is larger, but gravity limits the move to x.
    expect(xyPx(lastOf(states), 0)).toEqual([95, 100]);

    const above = fresh({ defs: [stalker(seek(player, 256), { gravity: true })] });
    placePlayer(above, 100, 10);
    put(above, "stalker", 100, 100);
    expect(xyPx(lastOf(trace(above, idle(5))), 0)).toEqual([100, 100]);
  });

  it("flee moves away from the player along the axis of larger distance, ties pick x", () => {
    const farX = fresh({ defs: [stalker(flee(player, 256))] });
    placePlayer(farX, 20, 25);
    put(farX, "stalker", 30, 30);
    expect(xyPx(lastOf(trace(farX, idle(3))), 0)).toEqual([33, 30]);

    const farY = fresh({ defs: [stalker(flee(player, 256))] });
    placePlayer(farY, 25, 20);
    put(farY, "stalker", 30, 30);
    expect(xyPx(lastOf(trace(farY, idle(3))), 0)).toEqual([30, 33]);

    const tie = fresh({ defs: [stalker(flee(player, 256))] });
    placePlayer(tie, 25, 25);
    put(tie, "stalker", 30, 30);
    expect(xyPx(at(trace(tie, idle(1)), 1), 0)).toEqual([31, 30]);

    const left = fresh({ defs: [stalker(flee(player, 256))] });
    placePlayer(left, 40, 30);
    put(left, "stalker", 30, 30);
    expect(xyPx(lastOf(trace(left, idle(3))), 0)).toEqual([27, 30]);
  });

  it("flee picks the nearest target and leaves the entity still when there is none", () => {
    const start = fresh({
      defs: [stalker(flee(defMatch("hunter"), 256)), def("hunter", "ghost", "neutral")],
    });
    put(start, "stalker", 60, 60);
    put(start, "hunter", 50, 60);
    put(start, "hunter", 120, 60);
    expect(xyPx(lastOf(trace(start, idle(3))), 0)).toEqual([63, 60]);

    const alone = fresh({
      defs: [stalker(flee(defMatch("hunter"), 256)), def("hunter", "ghost", "neutral")],
    });
    put(alone, "stalker", 60, 60);
    expect(xyPx(lastOf(trace(alone, idle(5))), 0)).toEqual([60, 60]);
  });

  it("flee with the gravity flag acts on x only", () => {
    const start = fresh({ defs: [stalker(flee(player, 256), { gravity: true })] });
    placePlayer(start, 90, 20);
    put(start, "stalker", 100, 100);
    expect(xyPx(lastOf(trace(start, idle(4))), 0)).toEqual([104, 100]);
  });
});

// ===================================================================================
describe("bounce (R10.1)", () => {
  it("moves at its velocity, then reverses x at a solid tile while y keeps moving", () => {
    const start = fresh({
      solid: column(8, 0, 19),
      defs: [
        def("ball", "enemy", "neutral", { behaviors: [{ type: "bounce", vx: 256, vy: 128 }] }),
      ],
    });
    put(start, "ball", 30, 50);
    const states = trace(start, idle(45));
    for (let n = 1; n <= 20; n++) {
      const entity = mustHave(at(states, n), 0);
      expect(entity.x).toBe(30 * PX + 256 * n);
    }
    for (let n = 1; n <= 45; n++) {
      expect(mustHave(at(states, n), 0).y).toBe(50 * PX + 128 * n);
    }
    const xs = states.slice(1).map((state) => mustHave(state, 0).x);
    expect(Math.max(...xs)).toBe(56 * PX);
    const final = mustHave(lastOf(states), 0);
    expect(final.x).toBeLessThanOrEqual(48 * PX);
    expect(final.vx).toBeLessThan(0);
  });

  it("turns at the level edge and is never removed", () => {
    const start = fresh({
      defs: [def("ball", "enemy", "neutral", { behaviors: [{ type: "bounce", vx: 256, vy: 0 }] })],
    });
    put(start, "ball", 100, 50);
    const states = trace(start, idle(300));
    for (const state of states) expect(byIndex(state, 0)).toBeDefined();
    const xs = states.map((state) => mustHave(state, 0).x);
    const peak = Math.max(...xs);
    expect(xs.some((x, n) => n > xs.indexOf(peak) && x < peak - 8 * PX)).toBe(true);
  });
});

// ===================================================================================
describe("shoot (R10.1)", () => {
  const turret = (dir: string) =>
    def("turret", "enemy", "neutral", {
      behaviors: [{ type: "shoot", def: "shot", everyFrames: 5, dir, speed: 512 }],
    });
  const shot = def("shot", "projectile", "neutral");

  it.each([
    ["right", 512, 0],
    ["left", -512, 0],
    ["up", 0, -512],
    ["down", 0, 512],
  ])("spawns an entity-owned projectile moving %s at the given speed", (dir, vx, vy) => {
    const start = fresh({ defs: [turret(dir), shot] });
    put(start, "turret", 80, 100);
    const state = lastOf(trace(start, idle(5)));
    const projectiles = ofDef(state, "shot");
    expect(projectiles).toHaveLength(1);
    const projectile = projectiles[0];
    expect(projectile?.index).toBe(1);
    expect(projectile?.owner).toBe(2);
    expect(projectile?.vx).toBe(vx);
    expect(projectile?.vy).toBe(vy);
  });

  it("shoots once per everyFrames of the entity's age", () => {
    const start = fresh({ defs: [turret("right"), shot] });
    put(start, "turret", 80, 100);
    const states = trace(start, idle(10));
    expect(at(states, 5).nextIndex).toBe(2);
    expect(at(states, 10).nextIndex).toBe(3);
  });

  it("flies on at the shot speed after it spawns", () => {
    const start = fresh({ defs: [turret("right"), shot] });
    put(start, "turret", 80, 100);
    const states = trace(start, idle(8));
    expect(mustHave(at(states, 8), 1).x - mustHave(at(states, 7), 1).x).toBe(512);
    expect(mustHave(at(states, 8), 1).y).toBe(mustHave(at(states, 7), 1).y);
  });

  it.each([
    [20, 100, -512, 0],
    [120, 100, 512, 0],
    [80, 20, 0, -512],
    [80, 170, 0, 512],
  ])("toward_player picks the dominant axis (player at %i, %i)", (px, py, vx, vy) => {
    const start = fresh({ defs: [turret("toward_player"), shot] });
    placePlayer(start, px, py);
    put(start, "turret", 80, 100);
    // The projectile may overlap nothing harmful: both roles are neutral.
    const projectile = ofDef(lastOf(trace(start, idle(5))), "shot")[0];
    expect(projectile?.vx).toBe(vx);
    expect(projectile?.vy).toBe(vy);
  });

  it("removes a projectile when it is blocked by a solid tile", () => {
    const start = fresh({ solid: column(8, 0, 19), defs: [shot] });
    put(start, "shot", 40, 60, { owner: 2, vx: 512 });
    const states = trace(start, idle(14));
    for (const state of states) {
      const projectile = byIndex(state, 0);
      if (projectile) expect(projectile.x).toBeLessThanOrEqual(56 * PX);
    }
    expect(byIndex(at(states, 14), 0)).toBeUndefined();
  });
});

// ===================================================================================
describe("lifetime (R10.1)", () => {
  it("removes the entity when its age reaches frames", () => {
    const start = fresh({
      defs: [
        def("ember", "enemy", "neutral", { behaviors: [{ type: "lifetime", frames: 4 }] }),
        def("spark", "projectile", "neutral", { behaviors: [{ type: "lifetime", frames: 2 }] }),
      ],
    });
    put(start, "ember", 60, 60);
    put(start, "spark", 90, 60);
    const states = trace(start, idle(6));
    expect(byIndex(at(states, 1), 1)).toBeDefined();
    expect(byIndex(at(states, 1), 0)).toBeDefined();
    expect(byIndex(at(states, 2), 1)).toBeUndefined();
    expect(byIndex(at(states, 3), 0)).toBeDefined();
    expect(byIndex(at(states, 4), 0)).toBeUndefined();
    expect(lastOf(states).entities).toHaveLength(0);
  });
});

// ===================================================================================
describe("removal outside the level and wrap (R10.7)", () => {
  it.each([
    ["right", 120, 100, 256, 0],
    ["left", 0, 100, -256, 0],
    ["bottom", 60, HEIGHT_PX - 8, 0, 256],
    ["top", 60, 0, 0, -256],
  ])("removes an entity once it is wholly outside the %s edge", (_edge, x, y, vx, vy) => {
    const start = fresh({
      defs: [def("drifter", "enemy", "neutral", { behaviors: [drift(vx, vy)] })],
    });
    put(start, "drifter", x, y);
    const states = trace(start, idle(10));
    expect(byIndex(at(states, 7), 0)).toBeDefined();
    expect(byIndex(at(states, 8), 0)).toBeUndefined();
  });

  it("keeps an entity that is only partly outside the level", () => {
    const start = fresh({ defs: [def("rock", "enemy", "neutral")] });
    put(start, "rock", 124, 100);
    put(start, "rock", -4, 100);
    const state = lastOf(trace(start, idle(5)));
    expect(state.entities).toHaveLength(2);
  });

  it("wraps positions modulo the level size when world.wrap is true", () => {
    const start = fresh({
      wrap: true,
      defs: [
        def("right", "enemy", "neutral", { behaviors: [drift(256, 0)] }),
        def("left", "enemy", "neutral", { behaviors: [drift(-256, 0)] }),
        def("down", "enemy", "neutral", { behaviors: [drift(0, 256)] }),
      ],
    });
    put(start, "right", 120, 100);
    put(start, "left", 4, 100);
    put(start, "down", 60, 188);
    const states = trace(start, idle(20));
    for (const state of states) expect(state.entities).toHaveLength(3);
    const end = lastOf(states);
    expect(mustHave(end, 0).x).toBe(((120 + 20) % WIDTH_PX) * PX);
    expect(mustHave(end, 0).y).toBe(100 * PX);
    expect(mustHave(end, 1).x).toBe((((4 - 20) % WIDTH_PX) + WIDTH_PX) * PX);
    expect(mustHave(end, 2).y).toBe(((188 + 20) % HEIGHT_PX) * PX);
  });
  it("with wrap and gravity, wraps X only and removes an entity below the bottom (D-108)", () => {
    const start = fresh({
      wrap: true,
      gravity: 32,
      defs: [
        def("right", "enemy", "neutral", { behaviors: [drift(256, 0)] }),
        def("down", "enemy", "neutral", { behaviors: [drift(0, 256)] }),
      ],
    });
    put(start, "right", 120, 100);
    put(start, "down", 60, HEIGHT_PX - 8);
    const states = trace(start, idle(20));
    const end = lastOf(states);
    expect(mustHave(end, 0).x).toBe(((120 + 20) % WIDTH_PX) * PX);
    expect(byIndex(at(states, 7), 1)).toBeDefined();
    expect(byIndex(at(states, 8), 1)).toBeUndefined();
  });
});

// ===================================================================================
describe("ghosts and blockers (R10.6)", () => {
  it("a ghost ignores solid tiles", () => {
    const start = fresh({
      solid: column(8, 0, 19),
      defs: [def("haunt", "ghost", "neutral", { behaviors: [drift(512, 0)] })],
    });
    put(start, "haunt", 40, 60);
    expect(mustHave(lastOf(trace(start, idle(20))), 0).x).toBe(80 * PX);
  });

  it("a ghost ignores solid entities", () => {
    const start = fresh({
      defs: [
        def("haunt", "ghost", "neutral", { behaviors: [drift(512, 0)] }),
        def("crate", "wall", "solid"),
      ],
    });
    put(start, "haunt", 40, 60);
    put(start, "crate", 64, 60);
    expect(mustHave(lastOf(trace(start, idle(20))), 0).x).toBe(80 * PX);
  });

  it("a non-ghost entity falls and lands on a solid entity", () => {
    const start = fresh({
      gravity: 32,
      defs: [def("faller", "enemy", "neutral", { gravity: true }), def("crate", "wall", "solid")],
    });
    put(start, "crate", 60, 100);
    put(start, "faller", 60, 0);
    expect(mustHave(lastOf(trace(start, idle(60))), 1).y).toBe(92 * PX);
  });
});

// ===================================================================================
describe("entity phases keep the engine pure", () => {
  const build = () => {
    const start = fresh({
      gravity: 32,
      solid: thickFloor(),
      defs: [
        def("walker", "enemy", "neutral", { gravity: true, behaviors: [patrol("x", 256)] }),
        def("drunk", "enemy", "neutral", {
          behaviors: [{ type: "wander", speed: 256, everyFrames: 2 }],
        }),
      ],
    });
    put(start, "walker", 20, 152);
    put(start, "drunk", 60, 60);
    return start;
  };

  it("does not modify the state it is given", () => {
    const start = build();
    const copy = structuredClone(start);
    const before = hashGameState(start);
    stepGame(start, 0);
    expect(hashGameState(start)).toBe(before);
    expect(start).toEqual(copy);
  });

  it("gives equal hashes on every frame over two runs", () => {
    const a = trace(build(), idle(50));
    const b = trace(build(), idle(50));
    for (let n = 0; n <= 50; n++) expect(hashGameState(at(a, n))).toBe(hashGameState(at(b, n)));
  });
});

// ===================================================================================
// Regression for a bug the GS-P5 property test (task 5.7) found. A spawn that lands wholly outside
// the level used to survive until the next frame's movement phase, so a frame ended with an entity
// outside the level and a later entity_destroyed event for something that never appeared.
describe("spawns wholly outside the level (GS-P5 regression)", () => {
  // Shrunk counterexample: a 3 by 2 tile level (6144 by 4096 units), the player at (0, 0) facing
  // left, and a shoot press. The projectile starts one tile ahead, at x = -2048, so its 8 pixel box
  // ends at x = 0 and touches no pixel of the level. The original run pressed shoot near frame 547.
  const LEVEL_W_UNITS = 3 * 8 * PX;
  const LEVEL_H_UNITS = 2 * 8 * PX;

  const counterexample = () => {
    const recipe = buildRecipe({ defs: [def("shot", "projectile", "neutral")] }) as unknown as {
      player: Record<string, unknown>;
      levels: Record<string, unknown>[];
    };
    recipe.player.abilities = ["shoot"];
    recipe.player.projectileDef = "shot";
    const level = recipe.levels[0] as Record<string, unknown>;
    level.width = 3;
    level.height = 2;
    level.rows = ["...", "..."];
    level.start = { x: 0, y: 0 };
    return createGame(recipe as unknown as Parameters<typeof createGame>[0], 1);
  };

  it("GS-P5: a projectile spawned wholly outside the level is removed at once, with no event", () => {
    const start = counterexample();
    // Left turns the player to face left. B goes down on the next frame, which shoots.
    const states = trace(start, [mask("left"), mask("left", "b"), ...hold(mask("left"), 6)]);
    const shot = start.def.entityDefIds.indexOf("shot");

    const spawnFrame = at(states, 2);
    expect(spawnFrame.player.x).toBe(0);
    expect(spawnFrame.player.y).toBe(0);
    expect(spawnFrame.player.facing).toBe(-1);
    // The level is the 6144 by 4096 unit box of the counterexample.
    expect(spawnFrame.def.levels[0]?.width).toBe(3);
    expect(spawnFrame.def.levels[0]?.height).toBe(2);
    expect(LEVEL_W_UNITS).toBe(6144);
    expect(LEVEL_H_UNITS).toBe(4096);

    for (let n = 2; n < states.length; n++) {
      const state = at(states, n);
      for (const entity of state.entities) {
        const size = (state.def.entitySizes[entity.def] ?? 0) * PX;
        const wholly =
          entity.x >= LEVEL_W_UNITS ||
          entity.x + size <= 0 ||
          entity.y >= LEVEL_H_UNITS ||
          entity.y + size <= 0;
        expect(wholly, `frame ${n}: entity ${entity.index} at (${entity.x}, ${entity.y})`).toBe(
          false,
        );
      }
      // The removed spawn is not a destroyed entity, so no frame carries a removal event.
      expect(state.events.filter((event) => event.kind === EVENT_REMOVED)).toEqual([]);
      expect(state.entities.filter((entity) => entity.def === shot)).toEqual([]);
    }
  });
});
