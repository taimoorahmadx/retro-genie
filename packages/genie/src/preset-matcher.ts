import {
  CONTROL_ABILITIES,
  type EditOp,
  FIXED_RANGES,
  type Recipe,
  SCHEMA_LIMITS,
} from "@retrogenie/schema";

// Spec: ai-edit-pipeline, task 1.3. Requirements 2.1 to 2.6 (design C2).
// Pure: no clock, no randomness, no network. The same wish and recipe always give the same ops,
// so the six presets work offline and match what the model would do.

type Level = Recipe["levels"][number];
type EntityDef = Recipe["entityDefs"][number];
type Behavior = EntityDef["behaviors"][number];

const HAUNTED_PALETTE = "haunted_purple";
const HAUNTED_LABEL = "moonlit_forest";
const JUMP_ABILITIES = ["jump", "double_jump"] as const;
// Starting jump strength for a player who gains jump on a control that had none.
const JUMP_STRENGTH_DEFAULT = 1024;
const COINS_PER_WISH = 5;
const COIN_SPAWN_SPEEDUP = 2 / 3;
const COIN_CAP_BONUS = 2;
const ENEMY_SPEEDUP = 3 / 2;

const set = (path: readonly (string | number)[], value: unknown): EditOp => ({
  type: "set",
  path,
  value,
});

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

// Scaling with trunc keeps the result on the integer grid the recipe uses.
const speedUp = (value: number): number =>
  clamp(Math.trunc(value * ENEMY_SPEEDUP), FIXED_RANGES.speed.min, FIXED_RANGES.speed.max);
const velocityUp = (value: number): number =>
  clamp(Math.trunc(value * ENEMY_SPEEDUP), FIXED_RANGES.velocity.min, FIXED_RANGES.velocity.max);

const fasterBehavior = (behavior: Behavior): Behavior => {
  switch (behavior.type) {
    case "drift":
    case "bounce":
      return { ...behavior, vx: velocityUp(behavior.vx), vy: velocityUp(behavior.vy) };
    case "patrol":
    case "wander":
    case "seek":
    case "flee":
      return { ...behavior, speed: speedUp(behavior.speed) };
    // A shooter's rate and a lifetime are not speed, so they are copied unchanged.
    case "shoot":
    case "lifetime":
      return behavior;
  }
};

function hauntedForest(recipe: Recipe): EditOp[] {
  const ops: EditOp[] = [];
  if (recipe.skin.palette !== HAUNTED_PALETTE) {
    ops.push(set(["skin", "palette"], HAUNTED_PALETTE));
  }
  if (recipe.skin.labelStyle !== HAUNTED_LABEL) {
    ops.push(set(["skin", "labelStyle"], HAUNTED_LABEL));
  }
  return ops;
}

function spookyPalette(recipe: Recipe): EditOp[] {
  return recipe.skin.palette === HAUNTED_PALETTE ? [] : [set(["skin", "palette"], HAUNTED_PALETTE)];
}

function doubleJump(recipe: Recipe): EditOp[] {
  if (recipe.world.gravity === 0) return [];
  const allowed = CONTROL_ABILITIES[recipe.player.control];
  if (!JUMP_ABILITIES.every((ability) => allowed.includes(ability))) return [];
  const have = recipe.player.abilities;
  const missing = JUMP_ABILITIES.filter((ability) => !have.includes(ability));
  if (missing.length === 0) return [];
  const ops: EditOp[] = [set(["player", "abilities"], [...have, ...missing])];
  // A jump strength of 0 would leave the new jump unable to lift the player.
  if (!have.includes("jump") && recipe.player.jumpStrength === 0) {
    ops.push(set(["player", "jumpStrength"], JUMP_STRENGTH_DEFAULT));
  }
  return ops;
}

function lowGravity(recipe: Recipe): EditOp[] {
  const gravity = recipe.world.gravity;
  if (gravity === 0) return [];
  const next = Math.max(1, Math.floor(gravity / 2));
  return next === gravity ? [] : [set(["world", "gravity"], next)];
}

function fasterEnemies(recipe: Recipe): EditOp[] {
  const ops: EditOp[] = [];
  for (const def of recipe.entityDefs) {
    if (def.kind !== "enemy" && def.kind !== "ghost") continue;
    const next = def.behaviors.map(fasterBehavior);
    // Behaviors are replaced as a whole list: the op parser rejects a path into one behavior.
    const changed = next.some(
      (behavior, index) => JSON.stringify(behavior) !== JSON.stringify(def.behaviors[index]),
    );
    if (changed) ops.push(set(["entityDefs", def.id, "behaviors"], next));
  }
  return ops;
}

// Coins come from a spawner when the level has one for the coin def. Only when it has none does
// the matcher place loose coins, so a level with a spawner never gets both.
function moreCoins(recipe: Recipe): EditOp[] {
  const def = recipe.entityDefs.find((d) => d.kind === "coin" && d.role === "collectible");
  const level = recipe.levels[0];
  if (def === undefined || level === undefined) return [];
  const spawners = level.spawners.filter((s) => s.def === def.id);
  if (spawners.length > 0) return spawnerOps(level, spawners);
  if (def.size !== 8) return [];
  return placementOps(recipe, level, def.id);
}

function spawnerOps(level: Level, spawners: Level["spawners"]): EditOp[] {
  const ops: EditOp[] = [];
  for (const spawner of spawners) {
    const everyFrames = Math.max(1, Math.ceil(spawner.everyFrames * COIN_SPAWN_SPEEDUP));
    const maxAlive = Math.min(SCHEMA_LIMITS.liveEntitiesMax, spawner.maxAlive + COIN_CAP_BONUS);
    const base = ["levels", level.id, "spawners", spawner.id];
    if (everyFrames !== spawner.everyFrames) ops.push(set([...base, "everyFrames"], everyFrames));
    if (maxAlive !== spawner.maxAlive) ops.push(set([...base, "maxAlive"], maxAlive));
  }
  return ops;
}

function placementOps(recipe: Recipe, level: Level, defId: string): EditOp[] {
  const room = Math.min(
    COINS_PER_WISH,
    SCHEMA_LIMITS.placementsPerLevelMax - level.placements.length,
  );
  if (room <= 0) return [];

  const isSolid = (x: number, y: number): boolean => {
    const ch = level.rows[y]?.[x];
    const tile = level.legend.find((entry) => entry.ch === ch)?.tile;
    return tile !== undefined && level.solidTiles.includes(tile);
  };
  const taken = new Set(level.placements.map((p) => `${p.x},${p.y}`));
  taken.add(`${level.start.x},${level.start.y}`);

  const candidates: { x: number; y: number }[] = [];
  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      if (isSolid(x, y) || taken.has(`${x},${y}`)) continue;
      // With gravity a coin must rest on something, or the player can never reach it.
      if (recipe.world.gravity > 0 && !(y + 1 < level.height && isSolid(x, y + 1))) continue;
      candidates.push({ x, y });
    }
  }

  const count = Math.min(room, candidates.length);
  if (count === 0) return [];
  // Spread the coins evenly across the candidate list, so they do not bunch up.
  const usedIds = new Set(recipe.levels.flatMap((l) => l.placements.map((p) => p.id)));
  const ops: EditOp[] = [];
  let k = 1;
  for (let i = 0; i < count; i++) {
    const cell = candidates[Math.floor((i * candidates.length) / count)];
    if (cell === undefined) continue;
    while (usedIds.has(`genie_coin_${k}`)) k++;
    const id = `genie_coin_${k}`;
    usedIds.add(id);
    ops.push({
      type: "add",
      path: ["levels", level.id, "placements"],
      entry: { id, def: defId, x: cell.x, y: cell.y },
    });
  }
  return ops;
}

interface Preset {
  readonly names: readonly string[];
  readonly build: (recipe: Recipe) => EditOp[];
}

const PRESETS: readonly Preset[] = [
  { names: ["haunted forest", "spooky forest"], build: hauntedForest },
  { names: ["double jump", "jump twice", "double jumping"], build: doubleJump },
  { names: ["low gravity", "lower gravity", "floaty"], build: lowGravity },
  {
    names: ["faster enemies", "fast enemies", "speed up enemies"],
    build: fasterEnemies,
  },
  { names: ["more coins", "extra coins", "add coins"], build: moreCoins },
  {
    names: ["spooky palette", "spooky colors", "spooky colours"],
    build: spookyPalette,
  },
];

// Ignores case and spacing, but needs an exact name: "haunted forests" is not a preset.
const normalize = (wish: string): string => wish.toLowerCase().trim().replace(/\s+/g, " ");

export function matchPreset(wish: string, recipe: Recipe): readonly EditOp[] | null {
  const key = normalize(wish);
  if (key === "") return null;
  const preset = PRESETS.find((candidate) => candidate.names.includes(key));
  if (preset === undefined) return null;
  const ops = preset.build(recipe);
  return ops.length === 0 ? null : ops;
}
