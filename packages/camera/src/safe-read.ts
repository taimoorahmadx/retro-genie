// Reads caller-supplied values without ever throwing. Typed arrays are recognized through the
// intrinsic %TypedArray% getters, so a subclass with a lying length or a Proxy cannot fool the check.
// Spec: camera-to-sprite, design C2. Requirements R1.14, R4.11.

export const UNREADABLE: unique symbol = Symbol("unreadable");

export function readProp(target: unknown, key: string): unknown {
  if (target === null || target === undefined) return UNREADABLE;
  try {
    return (target as Record<string, unknown>)[key];
  } catch {
    return UNREADABLE;
  }
}

const TYPED_ARRAY_PROTO = Object.getPrototypeOf(Uint8Array.prototype) as object;

const TAG_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, Symbol.toStringTag)?.get;

const LENGTH_GETTER = Object.getOwnPropertyDescriptor(TYPED_ARRAY_PROTO, "length")?.get;

// Returns the typed array kind name, or undefined for anything that is not a real typed array.
function typedArrayName(value: unknown): unknown {
  if (typeof value !== "object" || value === null || TAG_GETTER === undefined) return undefined;
  try {
    return Reflect.apply(TAG_GETTER, value, []);
  } catch {
    return undefined;
  }
}

export function isTypedArray(value: unknown): boolean {
  return typeof typedArrayName(value) === "string";
}

export function asByteArray(value: unknown): Uint8Array | Uint8ClampedArray | null {
  const name = typedArrayName(value);
  if (name === "Uint8Array" || name === "Uint8ClampedArray") {
    return value as Uint8Array | Uint8ClampedArray;
  }
  return null;
}

export function intrinsicLength(typed: Uint8Array | Uint8ClampedArray): number {
  return Reflect.apply(LENGTH_GETTER as (this: unknown) => number, typed, []);
}
