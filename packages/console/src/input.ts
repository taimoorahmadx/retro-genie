// Button bits, mask helpers, and the keyboard map. Spec: console-runtime, task 5.1
// (design "Input (R7)"). Masks are reduced to 8 bits before any bit work, so values
// from the host (negative numbers, fractions, NaN) can never set bits above bit 7.

export const BUTTON = {
  right: 0x01,
  left: 0x02,
  up: 0x04,
  down: 0x08,
  a: 0x10,
  b: 0x20,
  select: 0x40,
  start: 0x80,
} as const;

export type ButtonName = keyof typeof BUTTON;

// Bit order from bit 0 to bit 7. Code that loops over buttons uses this array, because
// object key order must not decide game logic.
export const BUTTON_ORDER: readonly ButtonName[] = [
  "right",
  "left",
  "up",
  "down",
  "a",
  "b",
  "select",
  "start",
];

// Reduces any number to an 8-bit mask. `| 0` maps NaN and infinities to 0 and truncates
// fractions, so the result is always an integer in 0..255.
export function toMask(n: number): number {
  return (n | 0) & 0xff;
}

export function isDown(mask: number, button: ButtonName): boolean {
  return (toMask(mask) & BUTTON[button]) !== 0;
}

export function pressedEdges(prev: number, cur: number): number {
  return toMask(cur) & ~toMask(prev) & 0xff;
}

export function releasedEdges(prev: number, cur: number): number {
  return toMask(prev) & ~toMask(cur) & 0xff;
}

// Start belongs to the host (pause menu). The host strips it before a mask reaches the
// simulation, so no game ever sees Start (D-41).
export const HOST_RESERVED_BUTTONS = BUTTON.start;

export function toSimMask(mask: number): number {
  return toMask(mask) & ~HOST_RESERVED_BUTTONS & 0xff;
}

// Uses KeyboardEvent.code, not key, so the same physical keys work on QWERTY and AZERTY
// (D-41).
export const KEY_MAP: readonly (readonly [string, ButtonName])[] = [
  ["ArrowUp", "up"],
  ["KeyW", "up"],
  ["ArrowDown", "down"],
  ["KeyS", "down"],
  ["ArrowLeft", "left"],
  ["KeyA", "left"],
  ["ArrowRight", "right"],
  ["KeyD", "right"],
  ["KeyX", "a"],
  ["KeyK", "a"],
  ["KeyZ", "b"],
  ["KeyJ", "b"],
  ["Enter", "start"],
  ["NumpadEnter", "start"],
  ["ShiftLeft", "select"],
  ["ShiftRight", "select"],
];

// A Map instead of a plain object, so names such as "constructor" never resolve to
// prototype properties.
const KEY_LOOKUP: ReadonlyMap<string, ButtonName> = new Map(KEY_MAP);

export function buttonForKeyCode(code: string): ButtonName | undefined {
  return KEY_LOOKUP.get(code);
}
