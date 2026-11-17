// Template health: every file in templates/ must be a valid recipe that boots and runs headless.
// Every failure message starts with the file name, so a bad seed is named in the test output.
// Spec: game-schema-and-template-system, task 6.1. Requirements 13.1 to 13.6.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BUTTON } from "@retrogenie/console";
import {
  createGame,
  type GameState,
  hashGameState,
  renderGame,
  stepGame,
} from "@retrogenie/engines";
import { SCHEMA_LIMITS, type ValidRecipe, validateRecipe } from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it } from "vitest";

const TEMPLATES_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "templates");
const EXPECTED_SEEDS = [
  "cat-pizza-race.json",
  "crypt-crawler.json",
  "falling-pumpkins.json",
  "haunted-forest-runner.json",
];
const FRAMES = 600;
const SEED = 1;

const templateFiles = readdirSync(TEMPLATES_DIR)
  .filter((name) => name.endsWith(".json"))
  .sort();

type InputLog = { name: string; mask: (frame: number) => number };

// A fixed linear congruential log. Start is cleared because it opens the pause menu.
function lcgLog(): number[] {
  const log: number[] = [];
  let s = 12345;
  for (let i = 0; i < FRAMES; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    log.push((s >>> 24) & ~BUTTON.start & 0xff);
  }
  return log;
}
const LCG = lcgLog();

const INPUT_LOGS: readonly InputLog[] = [
  { name: "no input", mask: () => 0 },
  { name: "right held", mask: () => BUTTON.right },
  { name: "fixed pseudo-random", mask: (frame) => LCG[frame] ?? 0 },
];

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function readJson(file: string): { ok: true; value: unknown } | { ok: false; message: string } {
  try {
    return { ok: true, value: JSON.parse(readFileSync(join(TEMPLATES_DIR, file), "utf8")) };
  } catch (error) {
    return { ok: false, message: `${file}: not valid JSON (${describeError(error)})` };
  }
}

function validate(file: string, input: unknown): ValidRecipe {
  const result = validateRecipe(input, {
    catalog: [],
    limits: SCHEMA_LIMITS,
    sizeFns: standInSizeFns,
  });
  if (!result.ok) {
    const first = result.error.slice(0, 5).map((e) => `${e.code} at ${JSON.stringify(e.path)}`);
    throw new Error(`${file}: validateRecipe failed: ${first.join("; ")}`);
  }
  return result.value;
}

// Hashes after 0..FRAMES steps, so entry 0 is the new game.
function hashRun(file: string, recipe: ValidRecipe, log: InputLog): number[] {
  let state: GameState;
  try {
    state = createGame(recipe, SEED);
  } catch (error) {
    throw new Error(`${file}: createGame threw (${describeError(error)})`);
  }
  const hashes = [hashGameState(state)];
  for (let frame = 0; frame < FRAMES; frame++) {
    try {
      state = stepGame(state, log.mask(frame)).state;
      renderGame(state);
      hashes.push(hashGameState(state));
    } catch (error) {
      throw new Error(
        `${file}: threw at frame ${frame} under "${log.name}" (${describeError(error)})`,
      );
    }
  }
  return hashes;
}

describe("seed recipes: the expected set", () => {
  it("templates/ holds the four seed files", () => {
    const missing = EXPECTED_SEEDS.filter((name) => !templateFiles.includes(name));
    expect(missing.map((name) => `${name}: missing from templates/`)).toEqual([]);
  });
});

describe.each(templateFiles)("template health: %s", (file) => {
  const parsed = readJson(file);

  it(`${file}: is valid JSON`, () => {
    expect(parsed.ok ? "" : parsed.message).toBe("");
  });

  it(`${file}: templateId equals the file name`, () => {
    if (!parsed.ok) throw new Error(parsed.message);
    const templateId =
      typeof parsed.value === "object" && parsed.value !== null
        ? (parsed.value as { templateId?: unknown }).templateId
        : undefined;
    expect(`${file}: templateId is ${JSON.stringify(templateId)}`).toBe(
      `${file}: templateId is ${JSON.stringify(file.replace(/\.json$/, ""))}`,
    );
  });

  it(`${file}: validateRecipe accepts it with the stand-in size functions and an empty catalog`, () => {
    if (!parsed.ok) throw new Error(parsed.message);
    expect(() => validate(file, parsed.value)).not.toThrow();
  });

  it(`${file}: createGame boots`, () => {
    if (!parsed.ok) throw new Error(parsed.message);
    const recipe = validate(file, parsed.value);
    expect(() => createGame(recipe, SEED), `${file}: createGame threw`).not.toThrow();
  });

  it(`${file}: the first rendered frame has more than one shade`, () => {
    if (!parsed.ok) throw new Error(parsed.message);
    const recipe = validate(file, parsed.value);
    const frame = renderGame(createGame(recipe, SEED));
    const shades = new Set<number>(frame);
    expect(`${file}: ${shades.size > 1 ? "more than one shade" : "single shade"}`).toBe(
      `${file}: more than one shade`,
    );
  });

  for (const log of INPUT_LOGS) {
    it(`${file}: ${FRAMES} frames under "${log.name}" run without a throw and replay to equal hashes`, () => {
      if (!parsed.ok) throw new Error(parsed.message);
      const recipe = validate(file, parsed.value);
      const first = hashRun(file, recipe, log);
      const second = hashRun(file, recipe, log);
      expect(first).toHaveLength(FRAMES + 1);
      const diverged = first.findIndex((hash, i) => hash !== second[i]);
      expect(
        diverged === -1
          ? `${file}: equal hashes`
          : `${file}: hashes differ at frame ${diverged} under "${log.name}"`,
      ).toBe(`${file}: equal hashes`);
    });
  }
});
