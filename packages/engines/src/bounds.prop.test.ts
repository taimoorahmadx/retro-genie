// GS-P5: the engine never breaks. Every frame finishes, and the state stays inside its bounds.
// Feature: game-schema-and-template-system, Property 5: The engine never breaks
// Validates: Requirements 7.10, 7.11, 8.12, 11.4
// Spec: game-schema-and-template-system, task 5.7.
import { checkSimulationContract } from "@retrogenie/console";
import { arbButtonLog } from "@retrogenie/console/testing";
import type { ValidRecipe } from "@retrogenie/schema";
import { arbRecipe } from "@retrogenie/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { simulation } from "./index";
import { renderGame } from "./scene";
import { createGame, type GameState, hashGameState } from "./state";
import { stepGame } from "./step";

const NUM_RUNS = 50;
// The console generator also makes very long logs; the property is stated for 0 to 600 frames.
const MAX_FRAMES = 600;
// Rendering every frame would dominate the run time, so check the pixels at a regular stride.
const RENDER_STRIDE = 25;
// Q23.8 fixed point: 256 units per pixel, held in a signed 32-bit word.
const UNITS_PER_PX = 256;
const FIXED_MIN = -2_147_483_648;
const FIXED_MAX = 2_147_483_647;
// Schema velocity range, 8 pixels per frame.
const VELOCITY_LIMIT = 2048;
const TILE_PX = 8;
// Design "Limits": healthMax and liveEntitiesMax. The schema package does not export its limits
// table from the main entry, so the two values are written here.
const HEALTH_MAX = 99;
const LIVE_ENTITIES_MAX = 64;
const TIMEOUT_MS = 120_000;

const arbLog = arbButtonLog.map((log) => log.slice(0, MAX_FRAMES));

function isFixed(value: number): boolean {
  return Number.isInteger(value) && value >= FIXED_MIN && value <= FIXED_MAX;
}

function isVelocity(value: number): boolean {
  return Number.isInteger(value) && Math.abs(value) <= VELOCITY_LIMIT;
}

// Returns the first broken bound as text, or undefined. Text keeps the shrunk failure readable.
function findBoundViolation(state: GameState): string | undefined {
  const { def } = state;
  if (state.counters.length !== def.counterMax.length) return "counter count changed";
  for (let i = 0; i < state.counters.length; i++) {
    const value = state.counters[i] as number;
    const max = def.counterMax[i] as number;
    if (!Number.isInteger(value) || value < 0 || value > max) {
      return `counter ${i} is ${value}, outside 0 to ${max}`;
    }
  }
  const health = state.playerHealth;
  if (!Number.isInteger(health) || health < 0 || health > HEALTH_MAX) {
    return `player health ${health} is outside 0 to ${HEALTH_MAX}`;
  }
  if (state.entities.length > LIVE_ENTITIES_MAX) {
    return `${state.entities.length} live entities, more than ${LIVE_ENTITIES_MAX}`;
  }
  const { player } = state;
  if (!isFixed(player.x) || !isFixed(player.y)) {
    return `player position (${player.x}, ${player.y}) is not a fixed-point integer`;
  }
  if (!isVelocity(player.vx) || !isVelocity(player.vy)) {
    return `player velocity (${player.vx}, ${player.vy}) is outside the velocity range`;
  }
  const level = def.levels[state.levelIndex];
  if (level === undefined) return `level index ${state.levelIndex} does not exist`;
  const width = level.width * TILE_PX * UNITS_PER_PX;
  const height = level.height * TILE_PX * UNITS_PER_PX;
  for (const entity of state.entities) {
    if (!isFixed(entity.x) || !isFixed(entity.y)) {
      return `entity ${entity.index} position (${entity.x}, ${entity.y}) is not fixed-point`;
    }
    if (!isVelocity(entity.vx) || !isVelocity(entity.vy)) {
      return `entity ${entity.index} velocity (${entity.vx}, ${entity.vy}) is out of range`;
    }
    if (!Number.isInteger(entity.hp) || entity.hp < 0 || entity.hp > HEALTH_MAX) {
      return `entity ${entity.index} health ${entity.hp} is outside 0 to ${HEALTH_MAX}`;
    }
    const size = (def.entitySizes[entity.def] ?? 0) * UNITS_PER_PX;
    // An entity that is wholly outside the level is removed in the frame it gets there.
    const inside =
      entity.x < width && entity.x + size > 0 && entity.y < height && entity.y + size > 0;
    if (!inside) {
      return `entity ${entity.index} at (${entity.x}, ${entity.y}) is outside a ${width} by ${height} level`;
    }
  }
  return undefined;
}

function findShadeViolation(state: GameState): string | undefined {
  const pixels = renderGame(state);
  for (let i = 0; i < pixels.length; i++) {
    const shade = pixels[i] as number;
    if (!Number.isInteger(shade) || shade < 0 || shade > 3) return `pixel ${i} has shade ${shade}`;
  }
  return undefined;
}

// Steps the whole log. Reports the first failure as text, so a throw is a failed property too.
function runLog(recipe: ValidRecipe, seed: number, log: Uint8Array): string | undefined {
  let state = createGame(recipe, seed);
  const start = findBoundViolation(state);
  if (start !== undefined) return `frame 0: ${start}`;
  for (let i = 0; i < log.length; i++) {
    const before = state;
    const wasOver = before.outcome !== 0;
    let result: ReturnType<typeof stepGame>;
    try {
      result = stepGame(state, log[i] ?? 0);
    } catch (error) {
      return `frame ${i + 1} threw: ${String(error)}`;
    }
    state = result.state;
    if (state.frame !== before.frame + (wasOver ? 0 : 1)) {
      return `frame ${i + 1} did not finish: frame counter is ${state.frame}`;
    }
    const broken = findBoundViolation(state);
    if (broken !== undefined) return `frame ${i + 1}: ${broken}`;
    // R11.4: once an outcome is set, the game stops and later steps return an equal state.
    if (wasOver && hashGameState(state) !== hashGameState(before)) {
      return `frame ${i + 1}: state changed after outcome ${before.outcome}`;
    }
    if ((i + 1) % RENDER_STRIDE === 0 || i + 1 === log.length) {
      const bad = findShadeViolation(state);
      if (bad !== undefined) return `frame ${i + 1}: ${bad}`;
    }
  }
  return undefined;
}

describe("GS-P5: the engine never breaks", () => {
  it(
    "GS-P5: every frame finishes without a throw and the state stays inside its bounds",
    () => {
      fc.assert(
        fc.property(arbRecipe, fc.integer(), arbLog, (recipe, seed, log) => {
          expect(runLog(recipe, seed, log)).toBeUndefined();
        }),
        { numRuns: NUM_RUNS },
      );
    },
    TIMEOUT_MS,
  );

  it(
    "GS-P5: checkSimulationContract reports no violation for any seed, log, and checkpoint interval",
    () => {
      fc.assert(
        fc.property(
          arbRecipe,
          fc.integer(),
          arbLog,
          fc.integer({ min: 1, max: 700 }),
          (recipe, seed, log, checkpointEvery) => {
            const violations = checkSimulationContract(
              simulation,
              () => createGame(recipe, seed),
              log,
              { checkpointEvery },
            );
            expect(violations).toEqual([]);
          },
        ),
        { numRuns: NUM_RUNS },
      );
    },
    TIMEOUT_MS,
  );
});
