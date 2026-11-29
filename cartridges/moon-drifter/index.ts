import { defineCartridge } from "@retrogenie/devkit";
import { type DrifterState, initialState, moonDrifterSimulation } from "./game";

export const cartridge = defineCartridge<DrifterState>({
  title: "Moon Drifter",
  paletteId: "haunted_purple",
  simulation: moonDrifterSimulation,
  initial: initialState,
});

export type { DrifterState };
