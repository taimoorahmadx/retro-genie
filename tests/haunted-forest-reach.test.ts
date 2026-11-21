// Haunted-forest reachability: a scripted bot drives the real engine and the 16 px hero must
// reach the exit of every level by walking right and jumping at pit edges. Hazards are removed
// so that this probe measures the map (pit widths, headroom, platforms), not enemy timing.
// Spec: arcade-shelf, task 5.2 (art polish).
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cartridgeSizeFns } from "@retrogenie/cartridge";
import { BUTTON } from "@retrogenie/console";
import { createGame, type GameState, stepGame } from "@retrogenie/engines";
import { SCHEMA_LIMITS, type ValidRecipe, validateRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { readRecipeDir, startAtLevel } from "./health-kit";

const SHELF_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "templates", "shelf");
const SEED = 1;
const UNITS_PER_PX = 256;
const TILE_PX = 8;
const HERO_PX = 16;
// A level is 96 tiles = 768 px at 1 px per frame, so this leaves about 2.3x slack for jumps.
const MAX_FRAMES = 1800;
// How far the hero's right edge is past the start of a pit when A is pressed. The measured
// take-off window of a 5-tile pit is 17 px, so offsets across 1..13 span the early half of it.
const TAKE_OFF_DEPTHS = [1, 5, 9, 13] as const;
// Every sampled depth must cross every level: the measured take-off window of the widest pit
// (5 tiles) is 17 px, so one lucky timing cannot pass.
const MIN_WORKING_DEPTHS = TAKE_OFF_DEPTHS.length;

function loadRecipe(): ValidRecipe {
  const file = readRecipeDir(SHELF_DIR).find((candidate) => candidate.id === "haunted-forest");
  if (file === undefined) throw new Error("templates/shelf/haunted-forest.json is missing");
  const result = validateRecipe(file.json, {
    catalog: [],
    limits: SCHEMA_LIMITS,
    sizeFns: cartridgeSizeFns,
  });
  if (!result.ok) throw new Error(`haunted-forest.json is not valid: ${result.error[0]?.code}`);
  return result.value;
}

// The recipe with every hazard placement and every spawner removed.
function withoutHazards(recipe: ValidRecipe): ValidRecipe {
  const hazards = new Set(
    recipe.entityDefs.filter((def) => def.role === "hazard").map((def) => def.id),
  );
  return {
    ...recipe,
    levels: recipe.levels.map((level) => ({
      ...level,
      placements: level.placements.filter((placement) => !hazards.has(placement.def)),
      spawners: [],
    })),
  };
}

interface Reading {
  readonly onGround: boolean;
  // Pixels between the start of the pit under the hero's right edge and that edge, or 0 when the
  // hero's right edge is over solid ground.
  readonly pitDepth: number;
}

function read(state: GameState): Reading {
  const level = state.def.levels[state.levelIndex];
  if (level === undefined) throw new Error("the game has no current level");
  const solidAt = (col: number, row: number): boolean =>
    col >= 0 && col < level.width && row >= 0 && row < level.height
      ? level.solid[row * level.width + col] === 1
      : false;

  const left = state.player.x / UNITS_PER_PX;
  const feet = state.player.y / UNITS_PER_PX + HERO_PX;
  const row = Math.floor(feet / TILE_PX);
  const touchingTop = Number.isInteger(feet) && feet % TILE_PX === 0;
  let onGround = false;
  if (touchingTop) {
    for (
      let col = Math.floor(left / TILE_PX);
      col <= Math.floor((left + HERO_PX - 1) / TILE_PX);
      col++
    ) {
      if (solidAt(col, row)) onGround = true;
    }
  }

  const rightPx = left + HERO_PX - 1;
  let col = Math.floor(rightPx / TILE_PX);
  if (solidAt(col, row)) return { onGround, pitDepth: 0 };
  while (col > 0 && !solidAt(col - 1, row)) col--;
  return { onGround, pitDepth: rightPx - col * TILE_PX + 1 };
}

interface Run {
  readonly reached: boolean;
  readonly frames: number;
  readonly why: string;
}

function runLevel(recipe: ValidRecipe, n: number, takeOffDepth: number): Run {
  const start = startAtLevel(withoutHazards(recipe), n);
  const nextId = recipe.levels[n + 1]?.id;
  let state = createGame(start, SEED);
  let heldA = false;
  for (let frame = 0; frame < MAX_FRAMES; frame++) {
    const { onGround, pitDepth } = read(state);
    heldA = onGround ? pitDepth >= takeOffDepth : heldA;
    state = stepGame(state, BUTTON.right | (heldA ? BUTTON.a : 0)).state;

    if (state.outcome === 2) return { reached: false, frames: frame, why: "lost" };
    if (nextId === undefined) {
      if (state.outcome === 1) return { reached: true, frames: frame, why: "won" };
    } else if (state.def.levelIds[state.levelIndex] === nextId) {
      return { reached: true, frames: frame, why: `entered ${nextId}` };
    }
  }
  const x = Math.round(state.player.x / UNITS_PER_PX);
  const y = Math.round(state.player.y / UNITS_PER_PX);
  return { reached: false, frames: MAX_FRAMES, why: `stuck at x ${x}, y ${y}` };
}

describe("haunted-forest exit reachability (16 px hero)", () => {
  const recipe = loadRecipe();

  it("the hero is 16 px, so the probe measures the 16 px jump", () => {
    expect(recipe.player.size).toBe(16);
  });

  for (let n = 0; n < 6; n++) {
    it(`level ${n + 1}: the exit is reachable by walking right and jumping at pit edges`, () => {
      const runs = TAKE_OFF_DEPTHS.map((depth) => ({ depth, ...runLevel(recipe, n, depth) }));
      const working = runs.filter((run) => run.reached);
      expect(
        working.length,
        `take-off depths that reach the exit: ${JSON.stringify(runs)}`,
      ).toBeGreaterThanOrEqual(MIN_WORKING_DEPTHS);
    });
  }
});
