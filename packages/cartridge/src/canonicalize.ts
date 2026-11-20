// Canonical JSON in the RFC 8785 (JCS) form (design C3). Own walk, so that __proto__ is an
// ordinary key and hostile input hits the depth and node caps. Never throws, never writes to input.
// Spec: cartridge-format, task 1.2. Requirements 1.1, 1.2, 1.3, 1.7.
import {
  CANONICAL_MAX_DEPTH,
  CANONICAL_MAX_NODES,
  type CanonicalError,
  type Result,
} from "./types";

// Thrown inside the walk and caught at the top, so the caller only sees one error code.
class Rejected {}

interface WalkState {
  nodes: number;
}

function reject(): never {
  throw new Rejected();
}

// RFC 8785 sorts keys by UTF-16 code units, and a lone surrogate has no UTF-8 form.
function checkString(text: string): void {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        reject();
      }
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      reject();
    }
  }
}

function writeArray(value: unknown[], depth: number, path: Set<object>, state: WalkState): string {
  const items: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, i);
    // A hole has no descriptor; a getter has no value field.
    if (descriptor === undefined || !("value" in descriptor)) {
      reject();
    }
    items.push(write(descriptor.value, depth + 1, path, state));
  }
  return `[${items.join(",")}]`;
}

function writeObject(value: object, depth: number, path: Set<object>, state: WalkState): string {
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    reject();
  }
  const keys = Reflect.ownKeys(value);
  const entries: { key: string; value: unknown }[] = [];
  for (const key of keys) {
    if (typeof key !== "string") {
      reject();
    }
    checkString(key);
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) {
      reject();
    }
    entries.push({ key, value: descriptor.value });
  }
  // Default sort compares UTF-16 code units, as RFC 8785 section 3.2.3 requires.
  entries.sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0));
  const members = entries.map(
    (entry) => `${JSON.stringify(entry.key)}:${write(entry.value, depth + 1, path, state)}`,
  );
  return `{${members.join(",")}}`;
}

function write(value: unknown, depth: number, path: Set<object>, state: WalkState): string {
  state.nodes += 1;
  if (state.nodes > CANONICAL_MAX_NODES) {
    reject();
  }
  if (value === null) {
    return "null";
  }
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number":
      // JSON.stringify gives the ECMAScript number form, which RFC 8785 uses; it writes -0 as 0.
      if (!Number.isFinite(value)) {
        reject();
      }
      return JSON.stringify(value);
    case "string":
      checkString(value);
      return JSON.stringify(value);
    case "object": {
      // Shared references are fine; only a value that contains itself is rejected.
      if (path.has(value)) {
        reject();
      }
      if (depth >= CANONICAL_MAX_DEPTH) {
        reject();
      }
      path.add(value);
      const text = Array.isArray(value)
        ? writeArray(value, depth, path, state)
        : writeObject(value, depth, path, state);
      path.delete(value);
      return text;
    }
    default:
      // undefined, function, symbol, and bigint have no JSON form.
      reject();
  }
}

export function canonicalString(value: unknown): Result<string, CanonicalError> {
  try {
    return { ok: true, value: write(value, 0, new Set(), { nodes: 0 }) };
  } catch {
    return { ok: false, error: { code: "not_canonical_value" } };
  }
}

export function canonicalize(value: unknown): Result<Uint8Array, CanonicalError> {
  const text = canonicalString(value);
  if (!text.ok) {
    return text;
  }
  return { ok: true, value: new TextEncoder().encode(text.value) };
}
