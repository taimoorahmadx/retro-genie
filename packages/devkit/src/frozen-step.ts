// Frozen_Step guard: a snapshot compare that catches any write to the state a step received.
// Spec: dev-kit, task 1.4. Requirements R2.2 to R2.5; design "Frozen_Step".
// The guard does not freeze anything. Freezing throws on typed arrays, misses Map and Set
// contents, and cannot name the path of a write. A snapshot never touches the caller's value.
import type { Simulation } from "@retrogenie/console";

const SHOW_MAX = 40;

export class StateMutationError extends Error {
  readonly path: string;
  readonly before: string;
  readonly after: string;

  constructor(path: string, before: string, after: string) {
    super(`${path} changed from ${before} to ${after}. A step must not write to its input state.`);
    this.name = "StateMutationError";
    this.path = path;
    this.before = before;
    this.after = after;
  }
}

export class UnsupportedStateError extends Error {
  readonly path: string;

  constructor(path: string, reason: string) {
    super(
      `${path} holds ${reason}, which the frozen-step guard cannot compare. Keep state as plain data.`,
    );
    this.name = "UnsupportedStateError";
    this.path = path;
  }
}

type TypedArray =
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | Float32Array
  | Float64Array
  | BigInt64Array
  | BigUint64Array;

type Kind = "primitive" | "array" | "typed" | "map" | "set" | "plain" | "unsupported";

function kindOf(value: unknown): Kind {
  if (typeof value === "function") return "unsupported";
  if (value === null || typeof value !== "object") return "primitive";
  if (Array.isArray(value)) return "array";
  if (ArrayBuffer.isView(value)) return value instanceof DataView ? "unsupported" : "typed";
  if (value instanceof Map) return "map";
  if (value instanceof Set) return "set";
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null ? "plain" : "unsupported";
}

function describeUnsupported(value: unknown): string {
  if (typeof value === "function") return "a function";
  const name = (value as { constructor?: { name?: unknown } } | null)?.constructor?.name;
  return typeof name === "string" && name !== "" ? `an instance of ${name}` : "an object";
}

// The text is for a human reading the error, so it names the shape and the value, not every entry.
function describe(value: unknown): string {
  switch (typeof value) {
    case "string":
      return JSON.stringify(value);
    case "number":
      return Object.is(value, -0) ? "-0" : String(value);
    case "bigint":
      return `${value}n`;
    case "symbol":
      return value.toString();
    case "function":
      return "a function";
    case "undefined":
      return "undefined";
    default:
      break;
  }
  if (value === null) return "null";
  switch (kindOf(value)) {
    case "array":
      return `array(${(value as unknown[]).length})`;
    case "typed":
      return `${(value as TypedArray).constructor.name}(${(value as TypedArray).length})`;
    case "map":
      return `Map(${(value as Map<unknown, unknown>).size})`;
    case "set":
      return `Set(${(value as Set<unknown>).size})`;
    case "plain":
      return `object(${Object.keys(value as object).join(", ")})`;
    default:
      return describeUnsupported(value);
  }
}

function short(value: unknown): string {
  const text = describe(value);
  return text.length > SHOW_MAX ? `${text.slice(0, SHOW_MAX - 3)}...` : text;
}

function mutation(path: string, before: unknown, after: unknown): StateMutationError {
  return new StateMutationError(path, short(before), short(after));
}

function cloneValue(value: unknown, path: string, seen: Map<object, unknown>): unknown {
  if (typeof value === "symbol") throw new UnsupportedStateError(path, "a symbol");
  const kind = kindOf(value);
  if (kind === "primitive") return value;
  if (kind === "unsupported") throw new UnsupportedStateError(path, describeUnsupported(value));

  const source = value as object;
  if (seen.has(source)) return seen.get(source);

  switch (kind) {
    case "array": {
      const copy: unknown[] = [];
      seen.set(source, copy);
      const items = source as unknown[];
      for (let i = 0; i < items.length; i++) {
        copy.push(cloneValue(items[i], `${path}[${i}]`, seen));
      }
      return copy;
    }
    case "typed": {
      // Typed arrays hold only numbers or bigints, so slice() is a full copy.
      const copy = (source as TypedArray).slice();
      seen.set(source, copy);
      return copy;
    }
    case "map": {
      const copy = new Map<unknown, unknown>();
      seen.set(source, copy);
      let index = 0;
      for (const [key, entry] of source as Map<unknown, unknown>) {
        const entryPath = `${path}[${index}]`;
        copy.set(cloneValue(key, entryPath, seen), cloneValue(entry, entryPath, seen));
        index++;
      }
      return copy;
    }
    case "set": {
      const copy = new Set<unknown>();
      seen.set(source, copy);
      let index = 0;
      for (const item of source as Set<unknown>) {
        copy.add(cloneValue(item, `${path}[${index}]`, seen));
        index++;
      }
      return copy;
    }
    default: {
      // Plain object. Keys are copied with defineProperty so a key named __proto__ stays data.
      const proto: unknown = Object.getPrototypeOf(source);
      const copy: Record<string, unknown> =
        proto === null ? Object.create(null) : ({} as Record<string, unknown>);
      seen.set(source, copy);
      for (const key of Object.keys(source)) {
        const field = cloneValue((source as Record<string, unknown>)[key], `${path}.${key}`, seen);
        Object.defineProperty(copy, key, {
          value: field,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      }
      return copy;
    }
  }
}

// Deep-copies a state into plain data. Shared references and cycles keep their shape in the copy.
export function snapshotState<S>(state: S): S {
  return cloneValue(state, "state", new Map()) as S;
}

// Compares a live state with a snapshot taken before the step. Throws StateMutationError at the
// first difference. Paths are rooted at "state".
export function diffState<S>(snapshot: S, state: S): void {
  diffNode(snapshot, state, "state", new Map());
}

function diffNode(before: unknown, after: unknown, path: string, seen: Map<object, object>): void {
  const kind = kindOf(after);
  if (kind === "primitive") {
    if (!Object.is(before, after)) throw mutation(path, before, after);
    return;
  }
  if (kind === "unsupported" || kind !== kindOf(before)) throw mutation(path, before, after);

  const snap = before as object;
  const live = after as object;
  // A pair seen before is either finished or on the stack, so stop here to end cycles.
  if (seen.get(snap) === live) return;
  seen.set(snap, live);

  switch (kind) {
    case "array": {
      const snapItems = snap as unknown[];
      const liveItems = live as unknown[];
      if (snapItems.length !== liveItems.length) throw mutation(path, snap, live);
      for (let i = 0; i < liveItems.length; i++) {
        diffNode(snapItems[i], liveItems[i], `${path}[${i}]`, seen);
      }
      return;
    }
    case "typed": {
      if (snap.constructor !== live.constructor) throw mutation(path, snap, live);
      const snapItems = snap as unknown as ArrayLike<unknown>;
      const liveItems = live as unknown as ArrayLike<unknown>;
      if (snapItems.length !== liveItems.length) throw mutation(path, snap, live);
      for (let i = 0; i < liveItems.length; i++) {
        if (!Object.is(snapItems[i], liveItems[i])) {
          throw mutation(`${path}[${i}]`, snapItems[i], liveItems[i]);
        }
      }
      return;
    }
    case "map": {
      const snapEntries = [...(snap as Map<unknown, unknown>)];
      const liveEntries = [...(live as Map<unknown, unknown>)];
      if (snapEntries.length !== liveEntries.length) throw mutation(path, snap, live);
      // Entry order is part of the state because Map iteration order is observable.
      for (let i = 0; i < liveEntries.length; i++) {
        const [snapKey, snapValue] = snapEntries[i] ?? [];
        const [liveKey, liveValue] = liveEntries[i] ?? [];
        diffNode(snapKey, liveKey, `${path}[${i}]`, seen);
        diffNode(snapValue, liveValue, `${path}[${i}]`, seen);
      }
      return;
    }
    case "set": {
      const snapItems = [...(snap as Set<unknown>)];
      const liveItems = [...(live as Set<unknown>)];
      if (snapItems.length !== liveItems.length) throw mutation(path, snap, live);
      for (let i = 0; i < liveItems.length; i++) {
        diffNode(snapItems[i], liveItems[i], `${path}[${i}]`, seen);
      }
      return;
    }
    default: {
      const snapKeys = Object.keys(snap);
      const liveKeys = Object.keys(live);
      if (
        snapKeys.length !== liveKeys.length ||
        Object.getPrototypeOf(snap) !== Object.getPrototypeOf(live)
      ) {
        throw mutation(path, snap, live);
      }
      for (const key of snapKeys) {
        if (!Object.hasOwn(live, key)) throw mutation(path, snap, live);
      }
      for (const key of snapKeys) {
        diffNode(
          (snap as Record<string, unknown>)[key],
          (live as Record<string, unknown>)[key],
          `${path}.${key}`,
          seen,
        );
      }
    }
  }
}

// Runs `sim.step` on a snapshot-checked state. A write to the incoming state throws
// StateMutationError and the caller's state is never changed. Errors from the step itself pass
// through unchanged. Non-plain state throws UnsupportedStateError before the step runs.
export function frozenStep<S>(sim: Simulation<S>): Simulation<S> {
  return {
    step(state, buttons) {
      const snapshot = snapshotState(state);
      const result = sim.step(state, buttons);
      diffState(snapshot, state);
      return result;
    },
    render: (state, target) => sim.render(state, target),
    hash: (state) => sim.hash(state),
  };
}
