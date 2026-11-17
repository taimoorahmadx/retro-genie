// Draws the state to the screen. Task 5.1 returns a blank frame. Later tasks draw the background,
// sprites, and HUD from the state.
// Spec: game-schema-and-template-system, task 5.1. Requirements 7.1.
import { createFramebuffer, type Framebuffer } from "@retrogenie/console";
import type { GameState } from "./state";

export function renderGame(_state: GameState, target?: Framebuffer): Framebuffer {
  const out = target ?? createFramebuffer();
  out.fill(0);
  return out;
}
