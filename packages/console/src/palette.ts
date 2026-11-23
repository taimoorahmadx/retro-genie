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
type P = PaletteDef;
// A fixed-length tuple keeps PALETTES[0] typed as a definition under noUncheckedIndexedAccess.
export const PALETTES: readonly [P, P, P, P, P, P, P, P, P, P, P, P] = Object.freeze([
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
  Object.freeze({
    id: "swamp_green",
    name: "Swamp Green",
    colors: Object.freeze([0xe0f0c0, 0x98c070, 0x4a7a3a, 0x1a2e14] as const),
  }),
  Object.freeze({
    id: "lava_red",
    name: "Lava Red",
    colors: Object.freeze([0xffe0a0, 0xf08030, 0xa02818, 0x300808] as const),
  }),
  Object.freeze({
    id: "snow_white",
    name: "Snow White",
    colors: Object.freeze([0xffffff, 0xc8dcf0, 0x7890b0, 0x283048] as const),
  }),
  Object.freeze({
    id: "deep_space",
    name: "Deep Space",
    colors: Object.freeze([0xe8e8ff, 0x8080c8, 0x383870, 0x08081c] as const),
  }),
  Object.freeze({
    id: "ocean_blue",
    name: "Ocean Blue",
    colors: Object.freeze([0xd8f4ff, 0x60b8e0, 0x206090, 0x082038] as const),
  }),
  Object.freeze({
    id: "candy_pink",
    name: "Candy Pink",
    colors: Object.freeze([0xfff0f8, 0xf8a0c8, 0xb04880, 0x401028] as const),
  }),
  Object.freeze({
    id: "desert_gold",
    name: "Desert Gold",
    colors: Object.freeze([0xfff4d0, 0xe8c070, 0xa07030, 0x402810] as const),
  }),
  Object.freeze({
    id: "mystic_purple",
    name: "Mystic Purple",
    colors: Object.freeze([0xf0e0ff, 0xb088e0, 0x604098, 0x200c38] as const),
  }),
]);

// Graveyard Green is the default (D-16).
export const DEFAULT_PALETTE_ID = "graveyard_green";
