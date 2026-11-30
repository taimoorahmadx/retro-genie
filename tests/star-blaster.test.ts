// Star Blaster behavior: the ship fires straight up on the first frame, and a simple bot that
// lines up under the nearest enemy and taps B clears all three levels and wins (D-126). The bot is
// a smoke check that the game can be won. It is not a play-test: only a person can ship the game.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cartridgeSizeFns } from "@retrogenie/cartridge";
import { BUTTON } from "@retrogenie/console";
import { createGame, type GameState, stepGame } from "@retrogenie/engines";
import { SCHEMA_LIMITS, type ValidRecipe, validateRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";

const FILE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "templates",
  "shelf",
  "star-blaster.json",
);
const PX = 256;

function load(): ValidRecipe {
  const result = validateRecipe(JSON.parse(readFileSync(FILE, "utf8")), {
    limits: SCHEMA_LIMITS,
    sizeFns: cartridgeSizeFns,
  });
  if (!result.ok) throw new Error(`star-blaster.json invalid: ${JSON.stringify(result.error)}`);
  return result.value;
}

// Aims under the lowest enemy and taps B. It never dodges.
function botMask(state: GameState, frame: number): number {
  const targets = state.entities.filter((e) => e.owner === 0);
  const me = state.player.x / PX + 8;
  let mask = frame % 2 === 0 ? BUTTON.b : 0;
  let target: GameState["entities"][number] | undefined;
  for (const e of targets) {
    if (state.def.entityKinds[e.def] !== "enemy") continue;
    if (target === undefined || e.y > target.y) target = e;
  }
  if (target !== undefined) {
    const x = target.x / PX + 4;
    if (x < me - 2) mask |= BUTTON.left;
    else if (x > me + 2) mask |= BUTTON.right;
  }
  return mask;
}

describe("star-blaster", () => {
  const recipe = load();
  it("fires a laser straight up from the top of the ship on the first frame", () => {
    const start = createGame(recipe, 1);
    const after = stepGame(start, BUTTON.b).state;
    const shot = after.entities.find((e) => e.owner === 1);
    expect(shot).toBeDefined();
    expect(shot?.vx).toBe(0);
    expect(shot?.vy).toBeLessThan(0);
    expect(shot?.y).toBe(after.player.y - 8 * PX);
  });
  it("the ship moves up and down as well as left and right", () => {
    const start = createGame(recipe, 1);
    const up = stepGame(start, BUTTON.up).state;
    const down = stepGame(up, BUTTON.down).state;
    expect(up.player.y).toBeLessThan(start.player.y);
    expect(down.player.y).toBeGreaterThan(up.player.y);
  });
  it("the story line fits one row and is cleared, so it never covers the ship for long", () => {
    for (const rule of recipe.rules) {
      for (const action of rule.actions) {
        if (action.type === "show_text") expect(action.text.length).toBeLessThanOrEqual(20);
      }
    }
    expect(recipe.rules.some((rule) => rule.id === "clear_text")).toBe(true);
  });
  it("a bot that aims and taps B clears all three levels and wins", () => {
    let state = createGame(recipe, 7);
    let deepest = 0;
    for (let frame = 0; frame < 9000 && state.outcome === 0; frame++) {
      state = stepGame(state, botMask(state, frame)).state;
      deepest = Math.max(deepest, state.levelIndex);
    }
    expect(deepest).toBe(2);
    expect(state.outcome).toBe(1);
  });
});
