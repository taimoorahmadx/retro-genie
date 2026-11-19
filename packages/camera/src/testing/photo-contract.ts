// Contract checks for a photo-to-sprite function. They take the function as an argument, so the
// Bayer half of the spec-vs-vibe experiment can run the same checks on its own function. They use
// node:assert/strict and throw on a violation, so they work in any test runner.
// Spec: camera-to-sprite, task 1.3. Property CS-P1.
import assert from "node:assert/strict";
import { inspect } from "node:util";
import { CAMERA_ERROR_CODES, type PhotoOptions, type PixelBuffer } from "../types";

export type PhotoFn = (pixels: unknown, options: unknown) => unknown;

const show = (value: unknown): string => inspect(value, { depth: 2, breakLength: 120 });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

// A deep copy that keeps each object's prototype. structuredClone turns a null-prototype object
// (which fast-check records can be) into a plain one, and deepStrictEqual then reports a false
// mismatch. Options only hold primitives and one crop object, so copying own keys is enough.
function snapshot<T>(value: T): T {
  if (typeof value !== "object" || value === null) return value;
  const copy = Object.create(Object.getPrototypeOf(value));
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined) continue;
    if ("value" in descriptor) descriptor.value = snapshot(descriptor.value);
    Object.defineProperty(copy, key, descriptor);
  }
  return copy;
}

// Checks one ok result and returns its tiles as plain number arrays.
// `size` is the size the call asked for, and `visibleOnly` tells whether shade 0 is forbidden.
function expectOkSprite(result: unknown, size: number, visibleOnly: boolean): number[][] {
  assert.ok(isRecord(result), `expected a result object, got ${show(result)}`);
  assert.equal(result.ok, true, `expected an ok result, got ${show(result)}`);
  const value = result.value;
  assert.ok(isRecord(value), `expected the ok value to be an object, got ${show(value)}`);
  assert.equal(value.size, size, "sprite size must equal the requested size");
  const tiles = value.tiles;
  assert.ok(Array.isArray(tiles), "tiles must be an array");
  assert.equal(tiles.length, size === 8 ? 1 : 4, "tile count must be 1 for size 8, 4 for size 16");
  const minShade = visibleOnly ? 1 : 0;
  return tiles.map((tile: unknown, index: number) => {
    assert.ok(
      Array.isArray(tile) || ArrayBuffer.isView(tile),
      `tile ${index} must be an array of shades`,
    );
    const shades = Array.from(tile as ArrayLike<number>);
    assert.equal(shades.length, 64, `tile ${index} must hold exactly 64 shades`);
    for (const shade of shades) {
      assert.ok(
        Number.isInteger(shade) && shade >= minShade && shade <= 3,
        `tile ${index} holds shade ${show(shade)}, expected an integer from ${minShade} to 3`,
      );
    }
    return shades;
  });
}

// For well-formed input: shape, range, determinism, the visibleShadesOnly rule, and no mutation.
export function checkPhotoContract(
  fn: PhotoFn,
  pixels: PixelBuffer,
  options: PhotoOptions | undefined,
): void {
  const dataRef = pixels.data;
  const dataBefore = Uint8Array.from(pixels.data);
  const widthBefore = pixels.width;
  const heightBefore = pixels.height;
  const keysBefore = Object.keys(pixels);
  const optionsBefore = snapshot(options);

  const size = options?.size ?? 16;
  const visibleOnly = options?.visibleShadesOnly === true;

  const first = fn(pixels, options);
  expectOkSprite(first, size, visibleOnly);

  // The output must not alias the input bytes, and tiles must not alias each other.
  const firstTiles = (first as { value: { tiles: unknown[] } }).value.tiles;
  assert.equal(new Set(firstTiles).size, firstTiles.length, "tiles must be distinct arrays");
  for (const tile of firstTiles) {
    if (ArrayBuffer.isView(tile)) {
      assert.notEqual(tile.buffer, pixels.data.buffer, "a tile shares memory with the input data");
    }
  }

  const second = fn(pixels, options);
  assert.deepStrictEqual(second, first, "two calls with equal input must give equal output");

  // The same call with visibleShadesOnly off and on: on equals off with every 0 turned into 1.
  const withFlag = (flag: boolean): unknown => ({ ...(options ?? {}), visibleShadesOnly: flag });
  const hidden = fn(pixels, withFlag(false));
  const shown = fn(pixels, withFlag(true));
  const hiddenTiles = expectOkSprite(hidden, size, false);
  const shownTiles = expectOkSprite(shown, size, true);
  assert.deepStrictEqual(
    shownTiles,
    hiddenTiles.map((tile) => tile.map((shade) => (shade === 0 ? 1 : shade))),
    "visibleShadesOnly true must equal the false output with each 0 replaced by 1",
  );
  assert.deepStrictEqual(
    first,
    visibleOnly ? shown : hidden,
    "the call without the flag override must match the matching flag variant",
  );

  // Nothing the caller owns may change.
  assert.strictEqual(pixels.data, dataRef, "pixels.data was replaced");
  assert.deepStrictEqual(Uint8Array.from(pixels.data), dataBefore, "pixels.data was written");
  assert.equal(pixels.width, widthBefore, "pixels.width changed");
  assert.equal(pixels.height, heightBefore, "pixels.height changed");
  assert.deepStrictEqual(Object.keys(pixels), keysBefore, "pixels gained or lost a key");
  assert.deepStrictEqual(options, optionsBefore, "options changed");
}

const describeThrown = (thrown: unknown): string => {
  try {
    return thrown instanceof Error ? thrown.message : String(thrown);
  } catch {
    return "a value that cannot be printed";
  }
};

// For any value in the pixels or options slot: no throw, and either an ok sprite or an error
// whose code is one of the ten known codes. Hostile values cannot be cloned, so no snapshot.
export function checkNeverThrows(fn: PhotoFn, pixels: unknown, options: unknown): void {
  let result: unknown;
  try {
    result = fn(pixels, options);
  } catch (thrown) {
    assert.fail(`the function threw: ${describeThrown(thrown)}`);
  }
  assert.ok(isRecord(result), `expected a result object, got ${show(result)}`);
  if (result.ok === true) {
    const value = result.value;
    assert.ok(isRecord(value), "ok value must be an object");
    assert.ok(value.size === 8 || value.size === 16, `bad sprite size ${show(value.size)}`);
    expectOkSprite(result, value.size, false);
    return;
  }
  assert.equal(result.ok, false, `result.ok must be true or false, got ${show(result.ok)}`);
  const error = result.error;
  assert.ok(isRecord(error), `expected an error object, got ${show(error)}`);
  assert.ok(
    (CAMERA_ERROR_CODES as readonly unknown[]).includes(error.code),
    `unknown error code ${show(error.code)}`,
  );
}
