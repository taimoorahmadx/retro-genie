// Pins overlap, role reactions, projectile hits, and the events behind the touch, area_entered,
// and entity_destroyed triggers. Hand-built recipes; entities are placed straight into the state.
// Counters change in the frame a rule fires, so "the counter is N after step k" pins the frame of
// the event. For entity_destroyed the design words the timing two ways (R8.9 says the frame after,
// the removal phases say the same frame), so those tests pin the count after the next frame and
// that it never repeats.
// Spec: game-schema-and-template-system, task 5.4. Requirements 8.5, 8.9, 8.10, 10.7, 10.8, 10.9.
import { describe, expect, it } from "vitest";
import {
  addCounter,
  areaEntered,
  at,
  aux,
  byIndex,
  def,
  defIndex,
  destroyed,
  fresh,
  HEIGHT_PX,
  hold,
  idle,
  lastOf,
  mask,
  matchDef,
  matchKind,
  matchPlayer,
  mustHave,
  PX,
  placePlayer,
  put,
  rule,
  score,
  selEvent,
  setCounter,
  touch,
  trace,
} from "./entity-test-kit";
import { stepGame } from "./step";

const gem = (amount = 5, counter = "score") =>
  def("gem", "coin", "collectible", { reward: { counter, amount } });
const ghoul = def("ghoul", "enemy", "hazard", { damage: 2, health: 3 });
const run = (start: ReturnType<typeof fresh>, frames: number) => lastOf(trace(start, idle(frames)));

// ===================================================================================
describe("overlap is decided on integer boxes (R10.7)", () => {
  it.each([
    [47, 40, true],
    [33, 40, true],
    [40, 47, true],
    [40, 33, true],
    [47, 47, true],
    [48, 40, false],
    [32, 40, false],
    [40, 48, false],
    [40, 32, false],
    [48, 48, false],
    [32, 32, false],
  ])(
    "an 8 pixel coin at (%i, %i) next to an 8 pixel player at (40, 40): overlap is %s",
    (x, y, hit) => {
      const start = fresh({ defs: [gem()] });
      placePlayer(start, 40, 40);
      put(start, "gem", x, y);
      const end = run(start, 1);
      expect(score(end)).toBe(hit ? 5 : 0);
      expect(end.entities).toHaveLength(hit ? 0 : 1);
    },
  );

  it("uses the floor of the fixed-point position", () => {
    const inside = fresh({ defs: [gem()] });
    placePlayer(inside, 40, 40);
    put(inside, "gem", 0, 40, { x: 48 * PX - 1 });
    expect(score(run(inside, 1))).toBe(5);

    const outside = fresh({ defs: [gem()] });
    placePlayer(outside, 40, 40);
    put(outside, "gem", 0, 40, { x: 48 * PX });
    expect(score(run(outside, 1))).toBe(0);

    const below = fresh({ defs: [gem()] });
    placePlayer(below, 40, 40);
    put(below, "gem", 0, 40, { x: 32 * PX + 255 });
    expect(score(run(below, 1))).toBe(0);
  });

  it.each([
    [25, true],
    [24, false],
    [47, true],
    [48, false],
  ])("a 16 pixel coin at x = %i next to an 8 pixel player at 40: overlap is %s", (x, hit) => {
    const start = fresh({
      defs: [
        def("big", "coin", "collectible", { size: 16, reward: { counter: "score", amount: 5 } }),
      ],
    });
    placePlayer(start, 40, 40);
    put(start, "big", x, 40);
    expect(score(run(start, 1))).toBe(hit ? 5 : 0);
  });
});

// ===================================================================================
describe("hazards hurt the player once per hurt window (R10.8)", () => {
  it("lowers health by the damage, opens the hurt window, and ignores hits inside it", () => {
    const start = fresh({ health: 5, defs: [ghoul] });
    placePlayer(start, 40, 40);
    put(start, "ghoul", 40, 40, { hp: 3 });
    const states = trace(start, idle(100));
    for (let n = 1; n <= 59; n++) expect(at(states, n).playerHealth).toBe(3);
    expect(at(states, 65).playerHealth).toBe(1);
    expect(at(states, 100).playerHealth).toBe(1);
    // The hazard is not removed by touching the player.
    expect(mustHave(at(states, 100), 0).hp).toBe(3);
  });

  it("counts the hurt window down by one each frame", () => {
    const start = fresh({ health: 5, defs: [ghoul] });
    placePlayer(start, 40, 40);
    put(start, "ghoul", 40, 40, { hp: 3 });
    const states = trace(start, idle(12));
    expect(at(states, 0).hurtFrames).toBe(0);
    expect(at(states, 1).hurtFrames).toBeGreaterThanOrEqual(59);
    expect(at(states, 1).hurtFrames).toBeLessThanOrEqual(60);
    for (let n = 2; n <= 12; n++) {
      expect(at(states, n).hurtFrames).toBe(at(states, n - 1).hurtFrames - 1);
    }
  });

  it("applies only one hit when two hazards overlap in the same frame", () => {
    const start = fresh({ health: 5, defs: [ghoul] });
    placePlayer(start, 40, 40);
    put(start, "ghoul", 40, 40, { hp: 3 });
    put(start, "ghoul", 42, 42, { hp: 3 });
    expect(run(start, 1).playerHealth).toBe(3);
  });

  it("never lowers health below 0", () => {
    const start = fresh({ health: 1, defs: [def("brute", "enemy", "hazard", { damage: 3 })] });
    placePlayer(start, 40, 40);
    put(start, "brute", 40, 40);
    expect(run(start, 3).playerHealth).toBe(0);
  });

  it("does nothing for a neutral entity or a solid one", () => {
    const start = fresh({
      health: 5,
      defs: [def("pal", "enemy", "neutral"), def("crate", "wall", "solid")],
    });
    placePlayer(start, 40, 40);
    put(start, "pal", 40, 40);
    put(start, "crate", 44, 44);
    const end = run(start, 10);
    expect(end.playerHealth).toBe(5);
    expect(end.entities).toHaveLength(2);
  });
});

// ===================================================================================
describe("collectibles (R10.8)", () => {
  it("a coin is removed and adds its reward to its counter", () => {
    const start = fresh({ defs: [gem(5)] });
    placePlayer(start, 40, 40);
    put(start, "gem", 40, 40);
    const end = run(start, 1);
    expect(score(end)).toBe(5);
    expect(aux(end)).toBe(0);
    expect(end.entities).toHaveLength(0);
  });

  it("adds the reward to the counter the recipe names", () => {
    const start = fresh({ defs: [gem(7, "aux")] });
    placePlayer(start, 40, 40);
    put(start, "gem", 40, 40);
    const end = run(start, 1);
    expect(aux(end)).toBe(7);
    expect(score(end)).toBe(0);
  });

  it("adds every coin touched and clamps the counter to its max", () => {
    const two = fresh({ defs: [gem(5)] });
    placePlayer(two, 40, 40);
    put(two, "gem", 40, 40);
    put(two, "gem", 41, 41);
    expect(score(run(two, 1))).toBe(10);

    const clamped = fresh({ defs: [gem(30, "aux")] });
    placePlayer(clamped, 40, 40);
    put(clamped, "gem", 40, 40);
    put(clamped, "gem", 41, 41);
    expect(aux(run(clamped, 1))).toBe(50);
  });

  it("leaves a neutral coin where it is and gives nothing", () => {
    const start = fresh({ defs: [def("fake", "coin", "neutral")] });
    placePlayer(start, 40, 40);
    put(start, "fake", 40, 40);
    const end = run(start, 5);
    expect(score(end)).toBe(0);
    expect(end.entities).toHaveLength(1);
  });

  it("an item or a key goes to the inventory, and the entity is removed", () => {
    const start = fresh({
      defs: [def("lamp", "item", "collectible"), def("brass", "key", "collectible")],
    });
    placePlayer(start, 40, 40);
    put(start, "lamp", 40, 40);
    put(start, "brass", 42, 40);
    const end = run(start, 1);
    expect(end.inventory).toEqual([defIndex(start, "lamp"), defIndex(start, "brass")]);
    expect(end.entities).toHaveLength(0);
    expect(score(end)).toBe(0);
  });

  it("a full inventory leaves the item in the level", () => {
    const names = Array.from({ length: 8 }, (_, i) => `held_${i}`);
    const start = fresh({
      startingItems: names,
      defs: [
        ...names.map((id) => def(id, "item", "collectible")),
        def("extra", "item", "collectible"),
      ],
    });
    expect(start.inventory).toHaveLength(8);
    placePlayer(start, 40, 40);
    put(start, "extra", 40, 40);
    const end = run(start, 5);
    expect(end.inventory).toEqual(start.inventory);
    expect(end.entities).toHaveLength(1);
  });

  it("picks up in ascending spawn index when only one slot is left", () => {
    const names = Array.from({ length: 7 }, (_, i) => `held_${i}`);
    const start = fresh({
      startingItems: names,
      defs: [
        ...names.map((id) => def(id, "item", "collectible")),
        def("first", "item", "collectible"),
        def("second", "item", "collectible"),
      ],
    });
    placePlayer(start, 40, 40);
    put(start, "first", 40, 40);
    put(start, "second", 41, 41);
    const end = run(start, 1);
    expect(end.inventory).toHaveLength(8);
    expect(end.inventory[7]).toBe(defIndex(start, "first"));
    expect(end.entities).toHaveLength(1);
    expect(end.entities[0]?.def).toBe(defIndex(start, "second"));
  });

  it("built-in reactions run before the recipe rules of the same frame (R8.10)", () => {
    const start = fresh({
      defs: [gem(5)],
      rules: [rule("late", touch(matchPlayer, matchDef("gem")), [setCounter("score", 50)])],
    });
    placePlayer(start, 40, 40);
    put(start, "gem", 40, 40);
    expect(score(run(start, 1))).toBe(50);
  });
});

// ===================================================================================
describe("projectiles (R10.9)", () => {
  const defs = [
    ghoul,
    def("bolt", "projectile", "neutral"),
    def("fireball", "projectile", "hazard", { damage: 2 }),
    def("pal", "enemy", "neutral", { health: 3 }),
  ];

  it("a player projectile is removed on a hazard and lowers its health by 1, removing it at 0", () => {
    let state = fresh({ health: 5, defs });
    put(state, "ghoul", 80, 80, { hp: 3 });
    for (const expected of [2, 1]) {
      put(state, "bolt", 80, 80, { owner: 1 });
      state = stepGame(state, 0).state;
      expect(mustHave(state, 0).hp).toBe(expected);
      expect(state.entities).toHaveLength(1);
    }
    put(state, "bolt", 80, 80, { owner: 1 });
    state = stepGame(state, 0).state;
    expect(state.entities).toHaveLength(0);
    expect(state.playerHealth).toBe(5);
  });

  it("a player projectile does nothing to a neutral entity", () => {
    const start = fresh({ defs });
    put(start, "pal", 80, 80, { hp: 3 });
    put(start, "bolt", 80, 80, { owner: 1 });
    const end = run(start, 1);
    expect(mustHave(end, 0).hp).toBe(3);
    expect(end.entities).toHaveLength(2);
  });

  it("an entity projectile hurts the player as a hazard and is removed", () => {
    const start = fresh({ health: 5, defs });
    placePlayer(start, 40, 40);
    put(start, "fireball", 40, 40, { owner: 2 });
    const end = run(start, 1);
    expect(end.playerHealth).toBe(3);
    expect(end.entities).toHaveLength(0);
  });
});

// ===================================================================================
describe("touch trigger (R8.9)", () => {
  const visitor = def("visitor", "enemy", "neutral");
  const countTouches = (a: Record<string, unknown>, b: Record<string, unknown>) =>
    rule("count", touch(a, b), [addCounter("score", 1)]);

  it("fires once at the start of an overlap, not every frame", () => {
    const start = fresh({
      defs: [visitor],
      rules: [countTouches(matchPlayer, matchDef("visitor"))],
    });
    placePlayer(start, 40, 40);
    put(start, "visitor", 40, 40);
    const states = trace(start, idle(10));
    expect(score(at(states, 1))).toBe(1);
    expect(score(at(states, 10))).toBe(1);
  });

  it("matches the two sides in either order", () => {
    const start = fresh({
      defs: [visitor],
      rules: [countTouches(matchDef("visitor"), matchPlayer)],
    });
    placePlayer(start, 40, 40);
    put(start, "visitor", 40, 40);
    expect(score(run(start, 3))).toBe(1);
  });

  it("fires again for each new overlap", () => {
    const start = fresh({
      defs: [visitor],
      rules: [countTouches(matchPlayer, matchDef("visitor"))],
    });
    placePlayer(start, 40, 40);
    put(start, "visitor", 40, 40);
    let state = stepGame(start, 0).state;
    expect(score(state)).toBe(1);
    mustHave(state, 0).x = 100 * PX;
    state = stepGame(state, 0).state;
    expect(score(state)).toBe(1);
    mustHave(state, 0).x = 40 * PX;
    state = stepGame(state, 0).state;
    expect(score(state)).toBe(2);
    state = stepGame(state, 0).state;
    expect(score(state)).toBe(2);
  });

  it("does not fire without an overlap", () => {
    const start = fresh({
      defs: [visitor],
      rules: [countTouches(matchPlayer, matchDef("visitor"))],
    });
    placePlayer(start, 40, 40);
    put(start, "visitor", 100, 100);
    expect(score(run(start, 5))).toBe(0);
  });

  it("fires in the frame the player walks into an entity", () => {
    const start = fresh({
      defs: [visitor],
      rules: [countTouches(matchPlayer, matchDef("visitor"))],
    });
    placePlayer(start, 16, 40);
    put(start, "visitor", 30, 40);
    const states = trace(start, hold(mask("right"), 10));
    expect(score(at(states, 6))).toBe(0);
    expect(score(at(states, 7))).toBe(1);
    expect(score(at(states, 10))).toBe(1);
  });

  it("matches a kind and fires once for each entity of it that is touched", () => {
    const start = fresh({
      defs: [
        def("imp", "enemy", "neutral"),
        def("bat", "enemy", "neutral"),
        def("pie", "item", "neutral"),
      ],
      rules: [countTouches(matchPlayer, matchKind("enemy"))],
    });
    placePlayer(start, 40, 40);
    put(start, "imp", 40, 40);
    put(start, "bat", 42, 42);
    put(start, "pie", 41, 41);
    expect(score(run(start, 3))).toBe(2);
  });

  it("fires for two entities that are not the player", () => {
    const defs = [def("ball", "enemy", "neutral"), def("crate", "wall", "solid")];
    const start = fresh({
      defs,
      rules: [countTouches(matchDef("ball"), matchDef("crate"))],
    });
    put(start, "ball", 80, 80);
    put(start, "crate", 84, 80);
    const states = trace(start, idle(10));
    expect(score(at(states, 1))).toBe(1);
    expect(score(at(states, 10))).toBe(1);

    const apart = fresh({ defs, rules: [countTouches(matchDef("ball"), matchDef("crate"))] });
    put(apart, "ball", 80, 80);
    put(apart, "crate", 90, 80);
    expect(score(run(apart, 5))).toBe(0);
  });

  it("event_entity is the non-player entity of a touch with the player", () => {
    const start = fresh({
      defs: [def("foe", "enemy", "neutral"), def("pal", "enemy", "neutral")],
      rules: [
        rule("pop", touch(matchPlayer, matchDef("foe")), [{ type: "destroy", target: selEvent }]),
      ],
    });
    placePlayer(start, 40, 40);
    put(start, "foe", 40, 40);
    put(start, "pal", 100, 100);
    const end = run(start, 2);
    expect(end.entities).toHaveLength(1);
    expect(end.entities[0]?.def).toBe(defIndex(start, "pal"));
  });

  it("event_entity is the entity matching side b when neither side is the player", () => {
    const start = fresh({
      defs: [def("ball", "enemy", "neutral"), def("crate", "enemy", "neutral")],
      rules: [
        rule("pop", touch(matchDef("ball"), matchDef("crate")), [
          { type: "destroy", target: selEvent },
        ]),
      ],
    });
    put(start, "ball", 80, 80);
    put(start, "crate", 84, 80);
    const end = run(start, 2);
    expect(end.entities).toHaveLength(1);
    expect(end.entities[0]?.def).toBe(defIndex(start, "ball"));
  });
});

// ===================================================================================
describe("area_entered trigger (R8.9)", () => {
  const gate = { id: "gate", x: 4, y: 4, w: 2, h: 2 };

  it("fires in the frame the player enters the area, and again on each re-entry", () => {
    const start = fresh({
      areas: [gate],
      rules: [rule("enter", areaEntered("gate"), [addCounter("score", 1)])],
    });
    placePlayer(start, 16, 40);
    const right = trace(start, hold(mask("right"), 32));
    expect(score(at(right, 8))).toBe(0);
    expect(score(at(right, 9))).toBe(1);
    expect(score(at(right, 32))).toBe(1);

    // After step 32 the player's box starts at pixel 48, outside the area. One step back re-enters.
    const left = trace(lastOf(right), hold(mask("left"), 8));
    expect(score(at(left, 1))).toBe(2);
    expect(score(at(left, 8))).toBe(2);
  });

  it("does not fire for a player that stays outside", () => {
    const start = fresh({
      areas: [gate],
      rules: [rule("enter", areaEntered("gate"), [addCounter("score", 1)])],
    });
    placePlayer(start, 90, 90);
    expect(score(run(start, 10))).toBe(0);
  });
});

// ===================================================================================
describe("contact with a flush solid entity (design: Contact with a blocking entity)", () => {
  const defs = [def("door", "door", "solid")];
  const rules = [rule("knock", touch(matchPlayer, matchDef("door")), [addCounter("score", 1)])];

  it("counts as a touch while the player pushes against it, once", () => {
    const start = fresh({ defs, rules });
    placePlayer(start, 40, 40);
    put(start, "door", 64, 40);
    const states = trace(start, hold(mask("right"), 30));
    expect(score(at(states, 8))).toBe(0);
    expect(score(at(states, 30))).toBe(1);
    expect(mustHave(at(states, 30), 0).x).toBe(64 * PX);
    expect(at(states, 30).player.x).toBe(56 * PX);
  });

  it("counts from the first frame when the player already stands flush and pushes", () => {
    const start = fresh({ defs, rules });
    placePlayer(start, 56, 40);
    put(start, "door", 64, 40);
    expect(score(lastOf(trace(start, hold(mask("right"), 10))))).toBe(1);
  });

  it("does not count when the player stands flush and does not push", () => {
    const start = fresh({ defs, rules });
    placePlayer(start, 56, 40);
    put(start, "door", 64, 40);
    expect(score(run(start, 10))).toBe(0);
  });
});

// ===================================================================================
describe("entity_destroyed trigger (R8.9)", () => {
  const ember = (id: string, kind = "enemy", frames = 3) =>
    def(id, kind, "neutral", { behaviors: [{ type: "lifetime", frames }] });
  const countDestroyed = (who: Record<string, unknown>) =>
    rule("count", destroyed(who), [addCounter("score", 1)]);

  it("fires once for an entity removed by lifetime, and not before it is removed", () => {
    const start = fresh({ defs: [ember("ember")], rules: [countDestroyed(matchDef("ember"))] });
    put(start, "ember", 60, 60);
    const states = trace(start, idle(10));
    expect(score(at(states, 2))).toBe(0);
    expect(score(at(states, 4))).toBe(1);
    expect(score(at(states, 10))).toBe(1);
  });

  it("fires once for each entity removed in the same frame", () => {
    const start = fresh({ defs: [ember("ember")], rules: [countDestroyed(matchDef("ember"))] });
    put(start, "ember", 60, 60);
    put(start, "ember", 90, 60);
    expect(score(run(start, 8))).toBe(2);
  });

  it("matches by definition or by kind", () => {
    const defs = [ember("ember"), ember("other"), ember("spark", "projectile")];
    const byDef = fresh({ defs, rules: [countDestroyed(matchDef("ember"))] });
    put(byDef, "ember", 60, 60);
    put(byDef, "other", 90, 60);
    put(byDef, "spark", 90, 100);
    expect(score(run(byDef, 8))).toBe(1);

    const byKind = fresh({ defs, rules: [countDestroyed(matchKind("enemy"))] });
    put(byKind, "ember", 60, 60);
    put(byKind, "other", 90, 60);
    put(byKind, "spark", 90, 100);
    expect(score(run(byKind, 8))).toBe(2);
  });

  it("fires for an entity removed outside the level", () => {
    const start = fresh({
      defs: [
        def("drifter", "enemy", "neutral", { behaviors: [{ type: "drift", vx: 0, vy: 256 }] }),
      ],
      rules: [countDestroyed(matchDef("drifter"))],
    });
    put(start, "drifter", 60, HEIGHT_PX - 8);
    const states = trace(start, idle(12));
    expect(score(at(states, 7))).toBe(0);
    expect(score(at(states, 9))).toBe(1);
    expect(score(at(states, 12))).toBe(1);
  });

  it("fires for a coin that the player collects", () => {
    const start = fresh({
      defs: [gem()],
      rules: [rule("seen", destroyed(matchDef("gem")), [addCounter("aux", 1)])],
    });
    placePlayer(start, 40, 40);
    put(start, "gem", 40, 40);
    const states = trace(start, idle(6));
    expect(aux(at(states, 2))).toBe(1);
    expect(aux(at(states, 6))).toBe(1);
  });

  it("fires for a hazard that a projectile brings to 0 health", () => {
    const start = fresh({
      defs: [ghoul, def("bolt", "projectile", "neutral")],
      rules: [countDestroyed(matchDef("ghoul"))],
    });
    put(start, "ghoul", 80, 80, { hp: 1 });
    put(start, "bolt", 80, 80, { owner: 1 });
    const states = trace(start, idle(6));
    expect(byIndex(at(states, 1), 0)).toBeUndefined();
    expect(score(at(states, 2))).toBe(1);
    expect(score(at(states, 6))).toBe(1);
  });
});
