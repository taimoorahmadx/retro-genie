// One frame of the simulation. The phases run in the order the design gives (design "Frame
// phases"): input, player movement, entity movement, spawners, collisions, rules, the spawn and
// destroy queues, win and lose, the level change, and the audio output.
// Spec: game-schema-and-template-system, tasks 5.1 to 5.5. Requirements 7.1, 7.5, 7.6, 8.1, 8.12,
// 12.5.
import { audioStep, type StepResult, toSimMask } from "@retrogenie/console";
import { findPairs, needsEntityPairs } from "./collide";
import { applySpawnsAndDestroys, moveEntities } from "./entities";
import { movePlayer } from "./player";
import { checkGoals, enterLevel, runRules, tickSpawners } from "./rules";
import { cloneState, type GameState } from "./state";

export function stepGame(state: GameState, buttons: number): StepResult<GameState> {
  // Once a win or lose outcome is set, the game is over: every later step returns an equal state.
  if (state.outcome !== 0) return { state: cloneState(state), audio: [] };

  const next = cloneState(state);
  // Removals from the last frame are the entity_destroyed events the rules see now. Removals from
  // this frame wait in next.events for the following frame.
  const carried = state.events;

  // Input phase.
  next.frame += 1;
  next.levelFrame += 1;
  next.prevButtons = state.buttons;
  next.buttons = toSimMask(buttons);
  next.shake = Math.max(0, next.shake - 1);
  next.hurtFrames = Math.max(0, next.hurtFrames - 1);
  next.events = [];
  // The audio queue holds only the commands this frame's rules queue.
  next.audioQueue = [];

  // Player movement (phase 2). Its block directions tell the collision phase what the player pushes.
  const push = movePlayer(next);

  // Entity movement (phase 3), spawners (phase 4), collisions (phase 5).
  moveEntities(next);
  tickSpawners(next);
  const pairs = findPairs(next, needsEntityPairs(next), push);

  // Rules (phase 6): role reactions, then each recipe rule in order.
  const pendingLevel = runRules(next, carried, pairs);

  // Spawn and destroy queues (phase 7), outcome (phase 8), level change (phase 9).
  applySpawnsAndDestroys(next);
  checkGoals(next);
  if (pendingLevel >= 0) enterLevel(next, pendingLevel);

  // Audio output (phase 10). The console sequencer returns new state and events, so the input
  // state's audio is never edited.
  const sound = audioStep(next.audio, next.audioQueue, next.def.soundBank);
  next.audio = sound.state;
  next.audioQueue = [];
  return { state: next, audio: sound.events };
}
