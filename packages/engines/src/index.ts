// Public entry point of @retrogenie/engines. Named re-exports only, so every export is listed
// here on purpose. Test helpers live under ./testing.
import type { Simulation } from "@retrogenie/console";
import { renderGame } from "./scene";
import { type GameState, hashGameState } from "./state";
import { stepGame } from "./step";

export { rngNext } from "@retrogenie/console";
export { type CompiledGame, compileRecipe } from "./compile";
export { renderGame } from "./scene";
export { createGame, type GameState, hashGameState } from "./state";
export { stepGame } from "./step";

export const simulation: Simulation<GameState> = {
  step: stepGame,
  render: renderGame,
  hash: hashGameState,
};
