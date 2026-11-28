// The phone's game host: the generic sim host bound to the Arcade engine. The loop itself lives
// in sim-host.ts, so the Dev Kit can reuse it for code cartridges.
import { createGame, type GameState, simulation } from "@retrogenie/engines";
import type { ValidRecipe } from "@retrogenie/schema";
import { createSimHost, type SimHost } from "./sim-host";

export { FRAME_MS, MAX_STEPS_PER_ADVANCE } from "./sim-host";

export type GameHost = SimHost<GameState>;

export function createGameHost(recipe: ValidRecipe, seed: number): GameHost {
  return createSimHost(simulation, createGame(recipe, seed));
}
