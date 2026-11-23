import { createGame, stepGame } from "@retrogenie/engines";
import type { PlayVerdict } from "@retrogenie/genie";
import type { ValidRecipe } from "@retrogenie/schema";

// A composed game is run headless before the player sees it. Validation proves a recipe is legal,
// not that it is a game: a hero over a pit, a spike on the start tile, or an exit next to the
// start all pass it. The engine is deterministic and runs in Node and in a Worker, so this is a
// cheap and repeatable way to reject them. Each reason is sent back to the model on a retry.
// Spec: ai-edit-pipeline follow-up (genie fixes of 2026-11-22). Never throws.

const BUTTON = { right: 0x01, left: 0x02, up: 0x04, down: 0x08, a: 0x10, b: 0x20 } as const;
const SEED = 1;
// A player needs a few seconds with the game before it ends, at 60 frames a second.
const LOSE_TOO_SOON = 60;
const WIN_TOO_SOON = 240;
const FRAMES_PER_SCENARIO = 240;

type Scenario = { readonly name: string; readonly mask: (frame: number) => number };

// A is pressed in pulses, so a jump or a flap happens more than once.
const pulse = (frame: number): number => (frame % 24 < 12 ? BUTTON.a : 0);
const SCENARIOS: readonly Scenario[] = [
  { name: "idle", mask: () => 0 },
  { name: "right", mask: (f) => BUTTON.right | pulse(f) },
  { name: "left", mask: (f) => BUTTON.left | pulse(f) },
  { name: "up", mask: (f) => BUTTON.up | BUTTON.right | pulse(f) },
  { name: "down", mask: (f) => BUTTON.down | BUTTON.left | pulse(f) },
  // B is pressed in pulses too, because a shot is fired once per press, not once per frame held.
  { name: "shoot", mask: (f) => BUTTON.right | (f % 20 < 10 ? BUTTON.b : 0) },
];

interface Run {
  readonly name: string;
  readonly outcome: 0 | 1 | 2;
  readonly frame: number;
  readonly moved: boolean;
}

function play(recipe: ValidRecipe, scenario: Scenario): Run {
  let state = createGame(recipe, SEED);
  const startX = state.player.x;
  const startY = state.player.y;
  let moved = false;
  let frame = 0;
  for (; frame < FRAMES_PER_SCENARIO && state.outcome === 0; frame += 1) {
    state = stepGame(state, scenario.mask(frame)).state;
    if (state.player.x !== startX || state.player.y !== startY) moved = true;
  }
  return { name: scenario.name, outcome: state.outcome, frame, moved };
}

export function checkPlayable(recipe: ValidRecipe): PlayVerdict {
  try {
    const runs = SCENARIOS.map((scenario) => play(recipe, scenario));
    const idle = runs[0] as Run;
    if (idle.outcome === 2 && idle.frame < LOSE_TOO_SOON) {
      return { ok: false, reason: "the player loses within one second without moving" };
    }
    if (runs.every((run) => run.outcome === 2 && run.frame < LOSE_TOO_SOON)) {
      return { ok: false, reason: "the player loses within one second whatever the buttons do" };
    }
    if (runs.some((run) => run.outcome === 1 && run.frame < WIN_TOO_SOON)) {
      return { ok: false, reason: "the game is won within four seconds, so the goal is too easy" };
    }
    if (!runs.some((run) => run.moved)) {
      return { ok: false, reason: "the player cannot move, maybe stuck inside a wall" };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: "the game crashes when it runs" };
  }
}
