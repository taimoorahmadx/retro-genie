import { defineCartridge } from "@retrogenie/devkit";
import { type GhostState, helloGhostSimulation, initialState } from "./game";

export const cartridge = defineCartridge<GhostState>({
  title: "HELLO GHOST",
  paletteId: "haunted_purple",
  simulation: helloGhostSimulation,
  initial: initialState,
});

export type { GhostState };
