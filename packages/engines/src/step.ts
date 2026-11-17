// One frame of the simulation. Task 5.1 runs only the input phase: reduce the mask, then advance
// the frame counters. Later tasks add the remaining phases in design order (design "Frame phases").
// Spec: game-schema-and-template-system, task 5.1. Requirements 7.1, 7.5, 7.6.
import { type StepResult, toSimMask } from "@retrogenie/console";
import { cloneState, type GameState } from "./state";

export function stepGame(state: GameState, buttons: number): StepResult<GameState> {
  const next = cloneState(state);
  next.frame += 1;
  next.levelFrame += 1;
  next.prevButtons = state.buttons;
  next.buttons = toSimMask(buttons);
  return { state: next, audio: [] };
}
