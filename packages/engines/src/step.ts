// One frame of the simulation. Task 5.2 runs the input phase, the rule phase, the goals, and the
// level change. Tasks 5.3 to 5.5 fill in the movement, collision, spawner, and audio phases in the
// design's order (design "Frame phases").
// Spec: game-schema-and-template-system, tasks 5.1 and 5.2. Requirements 7.1, 7.5, 7.6, 8.1, 8.12.
import { type StepResult, toSimMask } from "@retrogenie/console";
import { checkGoals, enterLevel, runRules } from "./rules";
import { cloneState, type GameState } from "./state";

export function stepGame(state: GameState, buttons: number): StepResult<GameState> {
  // Once a win or lose outcome is set, the game is over: every later step returns an equal state.
  if (state.outcome !== 0) return { state: cloneState(state), audio: [] };

  const next = cloneState(state);
  // Input phase.
  next.frame += 1;
  next.levelFrame += 1;
  next.prevButtons = state.buttons;
  next.buttons = toSimMask(buttons);
  next.shake = Math.max(0, next.shake - 1);
  next.events = [];

  // Rule phase, then goals (win before lose), then the level change.
  const pendingLevel = runRules(next);
  checkGoals(next);
  if (pendingLevel >= 0) enterLevel(next, pendingLevel);

  return { state: next, audio: [] };
}
