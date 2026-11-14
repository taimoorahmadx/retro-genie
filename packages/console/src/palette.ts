// Built-in palettes: fixed hardware data that skins pick by id (open point O-5).
// Colors come from art-style.md. Spec: console-runtime, task 6.3. Requirements 2.5, 2.6.

/** A color as 0xRRGGBB. */
export type Rgb = number;

/** Index 0 (lightest) to 3 (darkest). */
export type Palette = readonly [Rgb, Rgb, Rgb, Rgb];

export interface PaletteDef {
  readonly id: string;
  readonly name: string;
  readonly colors: Palette;
}

// Frozen so no caller can change a built-in palette at runtime.
export const PALETTES: readonly [PaletteDef, PaletteDef, PaletteDef, PaletteDef] = Object.freeze([
  Object.freeze({
    id: "graveyard_green",
    name: "Graveyard Green",
    colors: Object.freeze([0xd8e8b0, 0x8caa6a, 0x3e5c3e, 0x142014] as const),
  }),
  Object.freeze({
    id: "haunted_purple",
    name: "Haunted Purple",
    colors: Object.freeze([0xe8def2, 0xa48ac6, 0x5a4078, 0x1c1028] as const),
  }),
  Object.freeze({
    id: "pumpkin_dusk",
    name: "Pumpkin Dusk",
    colors: Object.freeze([0xf6e2b4, 0xe08a42, 0x7c3a2a, 0x201010] as const),
  }),
  Object.freeze({
    id: "bone_white",
    name: "Bone White",
    colors: Object.freeze([0xecece4, 0xa8a8a0, 0x58584f, 0x181818] as const),
  }),
]);

// Graveyard Green is the default (D-16).
export const DEFAULT_PALETTE_ID = "graveyard_green";
