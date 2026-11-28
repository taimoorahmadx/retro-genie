// Frozen_Step guard: a snapshot compare that detects any write to the incoming state.
// Spec: dev-kit, task 1.4. Requirements R2.2 to R2.5; design "Frozen_Step".
// Assumption pinned here: `diffState(snapshot, state)` returns normally when the two match and
// throws `StateMutationError` at the first difference. Paths are rooted at `state`.
import { readFileSync } from "node:fs";
import { BUTTON, createFramebuffer, runFrames, type Simulation } from "@retrogenie/console";
import { simulation as arcade, createGame } from "@retrogenie/engines";
import { SCHEMA_LIMITS, type ValidRecipe, validateRecipe } from "@retrogenie/schema";
import { describe, expect, it, vi } from "vitest";
import {
  diffState,
  frozenStep,
  StateMutationError,
  snapshotState,
  UnsupportedStateError,
} from "./frozen-step";

interface BaseState {
  player: { x: number; y?: number; z?: number };
  list: number[];
  flags: Uint8Array;
  scores: Map<string, number>;
  seen: Set<number>;
  value: number;
  nan: number;
  zero: number;
  hidden: number;
  label: string;
}

function makeState(): BaseState {
  return {
    player: { x: 5, y: 2 },
    list: [1, 2, 3],
    flags: new Uint8Array(4),
    scores: new Map([
      ["a", 1],
      ["b", 2],
    ]),
    seen: new Set([1, 2]),
    value: 5,
    nan: Number.NaN,
    zero: 0,
    hidden: 0,
    label: "ok",
  };
}

// A simulation whose step applies `mutate` to the incoming state and returns that same object.
function mutatingSim(mutate: (state: BaseState) => void): Simulation<BaseState> {
  return {
    step: (state) => {
      mutate(state);
      return { state, audio: [] };
    },
    render: (_state, target) => target ?? createFramebuffer(),
    // Ignores `hidden` on purpose: the guard must not rely on the hash.
    hash: (state) => state.value,
  };
}

function thrownBy(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  return undefined;
}

class Hero {
  readonly name = "hero";
}

describe("frozen-step", () => {
  it.each<[string, () => unknown]>([
    [
      "primitives incl. bigint, null, undefined, NaN, -0",
      () => [1, "s", true, 1n, null, undefined, Number.NaN, -0],
    ],
    ["plain object", () => ({ a: 1, b: { c: 2 } })],
    ["null-prototype object", () => Object.assign(Object.create(null), { a: 1, b: [2] })],
    ["array", () => [1, [2, 3], { a: 4 }]],
    [
      "typed arrays",
      () => ({ u8: new Uint8Array([1, 2, 3]), f64: new Float64Array([1.5, Number.NaN]) }),
    ],
    [
      "Map",
      () =>
        new Map<string, unknown>([
          ["a", 1],
          ["b", { c: 2 }],
        ]),
    ],
    ["Set", () => new Set([1, 2, 3])],
    [
      "shared reference",
      () => {
        const shared = { n: 1 };
        return { a: shared, b: shared };
      },
    ],
    [
      "cycle",
      () => {
        const root: Record<string, unknown> = { n: 1 };
        root.self = root;
        return root;
      },
    ],
  ])("accepts %s and a step that writes nothing is clean", (_name, make) => {
    const state = make();
    expect(() => snapshotState(state)).not.toThrow();
    const sim = frozenStep<unknown>({
      step: (s) => ({ state: s, audio: [] }),
      render: (_s, target) => target ?? createFramebuffer(),
      hash: () => 0,
    });
    expect(() => sim.step(state, 0)).not.toThrow();
    expect(() => diffState(snapshotState(state), state)).not.toThrow();
  });

  it("snapshotState deep-copies: later writes to the original do not reach the snapshot", () => {
    const state = makeState();
    const snap = snapshotState(state) as unknown as BaseState;
    expect(snap).not.toBe(state);
    expect(snap.player).not.toBe(state.player);
    expect(snap.flags).not.toBe(state.flags);
    state.player.x = 99;
    state.list.push(4);
    state.flags[1] = 7;
    expect(snap.player.x).toBe(5);
    expect(snap.list).toEqual([1, 2, 3]);
    expect(Array.from(snap.flags)).toEqual([0, 0, 0, 0]);

    // Shared references and cycles keep their aliasing in the clone.
    const shared = { n: 1 };
    const loop: Record<string, unknown> = { a: shared, b: shared };
    loop.self = loop;
    const copy = snapshotState(loop) as Record<string, unknown>;
    expect(copy.a).toBe(copy.b);
    expect(copy.a).not.toBe(shared);
    expect(copy.self).toBe(copy);
  });

  it.each<[string, (state: BaseState) => void, string, boolean]>([
    [
      "nested object field",
      (s) => {
        s.player.x = 6;
      },
      "state.player.x",
      true,
    ],
    [
      "array element",
      (s) => {
        s.list[1] = 9;
      },
      "state.list[1]",
      true,
    ],
    [
      "array push",
      (s) => {
        s.list.push(4);
      },
      "state.list",
      false,
    ],
    [
      "typed array element",
      (s) => {
        s.flags[2] = 1;
      },
      "state.flags[2]",
      true,
    ],
    [
      "Map.set",
      (s) => {
        s.scores.set("c", 3);
      },
      "state.scores",
      false,
    ],
    [
      "Map.delete",
      (s) => {
        s.scores.delete("a");
      },
      "state.scores",
      false,
    ],
    [
      "Set.add",
      (s) => {
        s.seen.add(3);
      },
      "state.seen",
      false,
    ],
    [
      "deleted key",
      (s) => {
        delete s.player.y;
      },
      "state.player",
      false,
    ],
    [
      "added key",
      (s) => {
        s.player.z = 1;
      },
      "state.player",
      false,
    ],
    [
      "NaN to a number",
      (s) => {
        s.nan = 0;
      },
      "state.nan",
      true,
    ],
    [
      "0 to -0",
      (s) => {
        s.zero = -0;
      },
      "state.zero",
      true,
    ],
  ])("frozenStep detects a write: %s", (_name, mutate, path, exact) => {
    const state = makeState();
    const error = thrownBy(() => frozenStep(mutatingSim(mutate)).step(state, 0));
    expect(error).toBeInstanceOf(StateMutationError);
    const found = (error as StateMutationError).path;
    if (exact) {
      expect(found).toBe(path);
    } else {
      expect(found.startsWith(path)).toBe(true);
    }
  });

  it("diffState returns for equal trees and throws StateMutationError on the first difference", () => {
    const before = makeState();
    const snap = snapshotState(before);
    expect(() => diffState(snap, makeState())).not.toThrow();
    const after = makeState();
    after.player.x = 6;
    expect(() => diffState(snap, after)).toThrow(StateMutationError);
  });

  it("StateMutationError carries the path and short before/after strings", () => {
    const error = thrownBy(() =>
      frozenStep(
        mutatingSim((s) => {
          s.player.x = 6;
        }),
      ).step(makeState(), 0),
    );
    expect(error).toBeInstanceOf(Error);
    const mutation = error as StateMutationError;
    expect(typeof mutation.path).toBe("string");
    expect(typeof mutation.before).toBe("string");
    expect(typeof mutation.after).toBe("string");
    expect(mutation.before).toContain("5");
    expect(mutation.after).toContain("6");

    const longState = makeState();
    longState.label = "x".repeat(200);
    const long = thrownBy(() =>
      frozenStep(
        mutatingSim((s) => {
          s.label = "y".repeat(200);
        }),
      ).step(longState, 0),
    ) as StateMutationError;
    expect(long.before.length).toBeLessThanOrEqual(40);
    expect(long.after.length).toBeLessThanOrEqual(40);
  });

  it.each<[string, () => unknown, string]>([
    ["class instance", () => ({ player: new Hero() }), "state.player"],
    ["function", () => ({ callback: () => 1 }), "state.callback"],
    // biome-ignore lint/style/noRestrictedGlobals: test constructs Date(0) to verify UnsupportedStateError
    ["Date", () => ({ when: new Date(0) }), "state.when"],
    ["WeakMap", () => ({ cache: new WeakMap() }), "state.cache"],
    ["WeakSet", () => ({ cache: new WeakSet() }), "state.cache"],
    ["symbol value", () => ({ tag: Symbol("t") }), "state.tag"],
    [
      "nested in an array",
      // biome-ignore lint/style/noRestrictedGlobals: test constructs Date(0) to verify UnsupportedStateError
      () => ({ entities: [{ ok: 1 }, { tag: new Date(0) }] }),
      "state.entities[1].tag",
    ],
  ])("rejects %s with UnsupportedStateError and its path", (_name, make, path) => {
    const error = thrownBy(() => snapshotState(make()));
    expect(error).toBeInstanceOf(UnsupportedStateError);
    expect(error).toBeInstanceOf(Error);
    expect((error as UnsupportedStateError).path).toBe(path);

    // frozenStep rejects it before the wrapped step runs.
    const step = vi.fn((s: unknown) => ({ state: s, audio: [] }));
    const sim = frozenStep<unknown>({
      step,
      render: (_s, target) => target ?? createFramebuffer(),
      hash: () => 0,
    });
    expect(thrownBy(() => sim.step(make(), 0))).toBeInstanceOf(UnsupportedStateError);
    expect(step).not.toHaveBeenCalled();
  });

  it("detects a write to a field that the game's hash ignores", () => {
    const state = makeState();
    const guarded = frozenStep(
      mutatingSim((s) => {
        s.hidden = 1;
      }),
    );
    expect(guarded.hash(state)).toBe(guarded.hash({ ...state, hidden: 1 }));
    const error = thrownBy(() => guarded.step(state, 0));
    expect(error).toBeInstanceOf(StateMutationError);
    expect((error as StateMutationError).path).toBe("state.hidden");
  });

  it("a clean step gives the same result and hash, leaves the caller's state alone, and never freezes", () => {
    interface Counter {
      n: number;
      log: number[];
    }
    const inner: Simulation<Counter> = {
      step: (s, buttons) => ({ state: { n: s.n + 1, log: [...s.log, buttons] }, audio: [] }),
      render: (_s, target) => target ?? createFramebuffer(),
      hash: (s) => s.n * 31 + s.log.length,
    };
    const guarded = frozenStep(inner);
    const start: Counter = { n: 0, log: [] };
    const copy = structuredClone(start);

    const plain = inner.step(start, 3);
    const result = guarded.step(start, 3);
    expect(result.state).toEqual(plain.state);
    expect(result.audio).toEqual(plain.audio);
    expect(guarded.hash(result.state)).toBe(inner.hash(plain.state));
    expect(start).toEqual(copy);
    expect(Object.isFrozen(start)).toBe(false);
    expect(Object.isFrozen(result.state)).toBe(false);
    expect(Object.isFrozen(result.state.log)).toBe(false);

    // A later step on the returned state works, and its own fields stay writable.
    const next = guarded.step(result.state, 4);
    expect(next.state).toEqual({ n: 2, log: [3, 4] });
    result.state.n = 10;
    expect(result.state.n).toBe(10);
  });

  it("passes the wrapped step's own error through unchanged, and passes render and hash through", () => {
    const boom = new RangeError("boom");
    const throwing = frozenStep<BaseState>({
      step: () => {
        throw boom;
      },
      render: (_s, target) => target ?? createFramebuffer(),
      hash: () => 0,
    });
    expect(thrownBy(() => throwing.step(makeState(), 0))).toBe(boom);

    const frame = createFramebuffer();
    const render = vi.fn(() => frame);
    const hash = vi.fn(() => 1234);
    const wrapped = frozenStep<BaseState>({
      step: (s) => ({ state: s, audio: [] }),
      render,
      hash,
    });
    const state = makeState();
    expect(wrapped.render(state, frame)).toBe(frame);
    expect(render).toHaveBeenCalledWith(state, frame);
    expect(wrapped.hash(state)).toBe(1234);
    expect(hash).toHaveBeenCalledWith(state);
  });

  it("does not report a mutation over 300 frames of the arcade engine (typed flags array)", () => {
    const file = new URL("../../../templates/shelf/candy-muncher.json", import.meta.url);
    const parsed = validateRecipe(JSON.parse(readFileSync(file, "utf8")), {
      catalog: [],
      limits: SCHEMA_LIMITS,
      // Size limits are not under test here, so the size functions report zero.
      sizeFns: { decompressed: () => 0, encoded: () => 0 },
    });
    if (!parsed.ok) throw new Error(`candy-muncher.json is not valid: ${parsed.error[0]?.code}`);
    const recipe: ValidRecipe = parsed.value;
    // Mixed movement and action buttons, Start masked off.
    const inputs = Uint8Array.from({ length: 300 }, (_v, i) => {
      const pattern = [
        BUTTON.right,
        BUTTON.right | BUTTON.a,
        BUTTON.down,
        BUTTON.left | BUTTON.b,
        0,
      ];
      return pattern[i % pattern.length] ?? 0;
    });
    const plain = runFrames(arcade, createGame(recipe, 1), inputs, { checkpointEvery: 30 });
    const guarded = runFrames(frozenStep(arcade), createGame(recipe, 1), inputs, {
      checkpointEvery: 30,
    });
    expect(guarded.frames).toBe(300);
    expect(guarded.checkpoints).toEqual(plain.checkpoints);
  });
});
