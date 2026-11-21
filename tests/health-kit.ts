// Helpers for the shelf and pattern health suites. No vitest import, so the MCP server and
// hooks can reuse them. Spec: arcade-shelf, task 3.1. Design C10, D-105, D-106.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { BUTTON } from "@retrogenie/console";
import {
  createGame,
  type GameState,
  hashGameState,
  renderGame,
  stepGame,
} from "@retrogenie/engines";
import type { ValidRecipe } from "@retrogenie/schema";

type Rule = ValidRecipe["rules"][number];
type Level = ValidRecipe["levels"][number];
type Behavior = ValidRecipe["entityDefs"][number]["behaviors"][number];

// The seed that every health run uses. Hashes depend on it, so it stays fixed.
const SEED = 1;

// Every input log below has this many frames. The shelf suite runs 600 frames.
const INPUT_LOG_FRAMES = 600;

export interface InputLog {
  readonly name: string;
  readonly mask: (frame: number) => number;
}

export interface RecipeFile {
  readonly file: string;
  readonly id: string;
  readonly json: unknown;
}

export interface DifficultyKnobs {
  readonly hazardPlacements: number;
  readonly hazardSpeed: number;
  readonly spawnerInterval: number;
}

export interface StoryCheck {
  readonly rules: readonly Rule[];
  readonly problems: readonly string[];
}

// Budgets from D-106. A shelf game over any of these fails the health suite.
export const SHELF_BUDGET = {
  cellsMax: 12_288,
  tileAssetsMax: 64,
  soundEffectsMax: 12,
  musicMin: 1,
  musicMax: 2,
  canonicalBytesMax: 32_768,
  encodedBytesMax: 5_600,
} as const;

// A fixed linear congruential log. Start is cleared because it opens the pause menu.
function lcgMasks(): readonly number[] {
  const masks: number[] = [];
  let s = 12345;
  for (let i = 0; i < INPUT_LOG_FRAMES; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    masks.push((s >>> 24) & ~BUTTON.start & 0xff);
  }
  return masks;
}
const LCG_MASKS = lcgMasks();

function maskAt(masks: readonly number[], frame: number): number {
  const mask = masks[frame];
  if (mask === undefined) {
    throw new RangeError(`input log has ${masks.length} frames, frame ${frame} is past its end`);
  }
  return mask;
}

export const INPUT_LOGS: readonly InputLog[] = [
  { name: "no input", mask: () => 0 },
  { name: "right held", mask: () => BUTTON.right },
  { name: "fixed pseudo-random", mask: (frame) => maskAt(LCG_MASKS, frame) },
];

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function parseJsonFile(path: string, file: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    throw new Error(`${file}: not valid JSON (${describeError(error)})`);
  }
}

// Reads every <id>.json in a folder, sorted by file name. Files starting with "_" (such as the
// pattern index) are skipped. A missing folder gives an empty list, so an empty shelf is valid.
export function readRecipeDir(dir: string): RecipeFile[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json") && !name.startsWith("_"))
    .filter((name) => statSync(join(dir, name)).isFile())
    .sort()
    .map((file) => ({
      file,
      id: file.slice(0, -".json".length),
      json: parseJsonFile(join(dir, file), file),
    }));
}

function levelAt(recipe: ValidRecipe, n: number): Level {
  const level = Number.isInteger(n) ? recipe.levels[n] : undefined;
  if (level === undefined) {
    throw new RangeError(`level index ${n} is not in this recipe`);
  }
  return level;
}

// The level named by `n` becomes the first level. Every other level keeps its order and its id,
// so every change_level, area, and goal reference still resolves (D-105).
export function startAtLevel(recipe: ValidRecipe, n: number): ValidRecipe {
  const first = levelAt(recipe, n);
  const rest = recipe.levels.filter((_, index) => index !== n);
  return { ...recipe, levels: [first, ...rest] };
}

// Runs `frames` steps of the game from its first level and returns one hash for the new game
// plus one per frame. A throw names the file, the level, and the frame.
export function bootRun(
  file: string,
  recipe: ValidRecipe,
  log: InputLog,
  frames: number,
): number[] {
  let state: GameState;
  try {
    state = createGame(recipe, SEED);
  } catch (error) {
    throw new Error(`${file}: createGame threw (${describeError(error)})`);
  }
  const hashes = [hashGameState(state)];
  for (let frame = 0; frame < frames; frame++) {
    try {
      state = stepGame(state, log.mask(frame)).state;
      renderGame(state);
      hashes.push(hashGameState(state));
    } catch (error) {
      const level = recipe.levels[0]?.id ?? "no level";
      throw new Error(
        `${file}: level ${level} threw at frame ${frame} under "${log.name}" (${describeError(error)})`,
      );
    }
  }
  return hashes;
}

// The speed a behavior adds to a hazard. Drift and bounce move by a velocity pair, so the
// larger component counts. Lifetime does not move anything.
function behaviorSpeed(behavior: Behavior): number {
  switch (behavior.type) {
    case "patrol":
    case "wander":
    case "seek":
    case "flee":
    case "shoot":
      return behavior.speed;
    case "drift":
    case "bounce":
      return Math.max(Math.abs(behavior.vx), Math.abs(behavior.vy));
    case "lifetime":
      return 0;
    default: {
      const unreachable: never = behavior;
      throw new Error(`unknown behavior ${JSON.stringify(unreachable)}`);
    }
  }
}

// The three knobs of C10 (R2.5). Hazard speed reads hazard defs that this level places or spawns.
// A level with no spawner has an infinite spawn interval.
export function difficultyKnobs(recipe: ValidRecipe, n: number): DifficultyKnobs {
  const level = levelAt(recipe, n);
  const defs = new Map(recipe.entityDefs.map((def) => [def.id, def]));
  const isHazard = (id: string): boolean => defs.get(id)?.role === "hazard";

  const hazardPlacements = level.placements.filter((placement) => isHazard(placement.def)).length;

  const usedDefs = [
    ...level.placements.map((placement) => placement.def),
    ...level.spawners.map((spawner) => spawner.def),
  ];
  let hazardSpeed = 0;
  for (const id of usedDefs) {
    const def = defs.get(id);
    if (def === undefined || def.role !== "hazard") continue;
    for (const behavior of def.behaviors) {
      hazardSpeed = Math.max(hazardSpeed, behaviorSpeed(behavior));
    }
  }

  const spawnerInterval = level.spawners.reduce(
    (lowest, spawner) => Math.min(lowest, spawner.everyFrames),
    Number.POSITIVE_INFINITY,
  );

  return { hazardPlacements, hazardSpeed, spawnerInterval };
}

// Story flag convention (C1). Level 0 is selected by `story_moved` false. Level i >= 1 with id L
// is selected by `on_<L>` true. `problems` lists the change_level rules into level n that do not
// set the flags that level needs, and each missing or wrong flag gets its own line.
export function storyRuleFor(recipe: ValidRecipe, n: number): StoryCheck {
  const level = levelAt(recipe, n);
  const selectFlag = n === 0 ? "story_moved" : `on_${level.id}`;
  const selectValue = n !== 0;

  const rules = recipe.rules.filter(
    (rule) =>
      rule.trigger.type === "game_start" &&
      rule.condition !== null &&
      rule.condition.type === "flag_is" &&
      rule.condition.flag === selectFlag &&
      rule.condition.value === selectValue &&
      rule.actions.some((action) => action.type === "show_text"),
  );

  const problems: string[] = [];
  if (n >= 1) {
    const required: { flag: string; value: boolean }[] = [
      { flag: "story_moved", value: true },
      { flag: `on_${level.id}`, value: true },
    ];
    const previous = recipe.levels[n - 1];
    if (n >= 2 && previous !== undefined) {
      required.push({ flag: `on_${previous.id}`, value: false });
    }
    for (const rule of recipe.rules) {
      const entersLevel = rule.actions.some(
        (action) => action.type === "change_level" && action.level === level.id,
      );
      if (!entersLevel) continue;
      for (const need of required) {
        const sets = rule.actions.some(
          (action) =>
            action.type === "set_flag" && action.flag === need.flag && action.value === need.value,
        );
        if (!sets) {
          problems.push(
            `${rule.id} enters level ${level.id} but does not set ${need.flag} to ${need.value}`,
          );
        }
      }
    }
  }

  return { rules, problems };
}

// A key for the player's art: the tile rows of each frame of the player's art slot, in order.
// It ignores every id, so two games with the same pixels get the same key (R2.4).
export function playerArtKey(recipe: ValidRecipe): string {
  const slotId = recipe.player.artSlot;
  const slot = recipe.artSlots.find((candidate) => candidate.id === slotId);
  if (slot === undefined) throw new Error(`player art slot ${slotId} is not in artSlots`);
  const tileRows = new Map(
    recipe.assets.flatMap((asset) => (asset.kind === "tile" ? [[asset.id, asset.rows]] : [])),
  );
  return slot.frames
    .map((frame) =>
      frame
        .map((tileId) => {
          const rows = tileRows.get(tileId);
          if (rows === undefined) throw new Error(`player art tile ${tileId} is not a tile asset`);
          return rows.join("/");
        })
        .join("+"),
    )
    .join("|");
}
