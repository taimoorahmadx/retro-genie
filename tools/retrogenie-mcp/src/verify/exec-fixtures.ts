import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Test helper for the execution-engine tests (spec dev-kit, task 4.8). Fixtures live in a
// git-ignored folder, never in lint-fixtures/cartridges, which the static-check test deletes.
const EXEC_DIR = fileURLToPath(new URL("../../lint-fixtures/exec", import.meta.url));

const created: string[] = [];

/** Writes `source` as `index.ts` in a fresh folder and returns the absolute folder path. */
export function makeFixtureDir(source: string): string {
  mkdirSync(EXEC_DIR, { recursive: true });
  // One folder per case: the module cache would otherwise return a stale import.
  const dir = mkdtempSync(path.join(EXEC_DIR, "fx-"));
  writeFileSync(path.join(dir, "index.ts"), source);
  created.push(dir);
  return dir;
}

/** Deletes every folder made by `makeFixtureDir` in this process. */
export function removeFixtureDirs(): void {
  for (const dir of created.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export interface CartridgeParts {
  /** Module-level code placed before the state type. */
  readonly prelude?: string;
  /** Statements run at the start of `step`, before the next state is built. */
  readonly stepBody?: string;
  /** Statements run in `render` after the framebuffer is drawn. */
  readonly renderBody?: string;
}

/** A small, clean code cartridge. Parts splice in a bug or a side effect. */
export function cartridgeSource(parts: CartridgeParts = {}): string {
  return `import { createFramebuffer, type Framebuffer, hashWords, type StepResult, toSimMask } from "@retrogenie/console";
import { defineCartridge } from "@retrogenie/devkit";
${parts.prelude ?? ""}
interface FixtureState {
  x: number;
  frame: number;
  seed: number;
  player: { y: number };
}
function initial(seed: number): FixtureState {
  return { x: 0, frame: 0, seed: seed >>> 0, player: { y: 0 } };
}
function step(state: FixtureState, input: number): StepResult<FixtureState> {
  const buttons = toSimMask(input);
  ${parts.stepBody ?? ""}
  return {
    state: {
      x: (state.x + (buttons & 3)) & 127,
      frame: state.frame + 1,
      seed: state.seed,
      player: { y: state.player.y },
    },
    audio: [],
  };
}
function render(state: FixtureState, target?: Framebuffer): Framebuffer {
  const fb = target ?? createFramebuffer();
  fb.fill(0);
  fb[state.x] = 3;
  ${parts.renderBody ?? ""}
  return fb;
}
// The hash leaves player.y out on purpose, so only the frozen step can see a write to it.
function hash(state: FixtureState): number {
  return hashWords([state.x, state.frame, state.seed]);
}
export const cartridge = defineCartridge<FixtureState>({
  title: "EXEC FIXTURE",
  paletteId: "haunted_purple",
  simulation: { step, render, hash },
  initial,
});
`;
}
