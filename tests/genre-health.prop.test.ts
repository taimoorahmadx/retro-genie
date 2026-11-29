// DIR-P1: all nine archetypes, art drawn per slot by size and role. Whatever the Director asks for, the game that the assembler returns is a valid recipe,
// meets its genre's invariants, and passes the same headless play check that the route uses.
// Spec: none. Vibe-coded in the Director rework (D-111), phase 2.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cartridgeSizeFns } from "@retrogenie/cartridge";
import { createGame, type GameState, stepGame } from "@retrogenie/engines";
import {
  ARCHETYPES,
  type AssetLibrary,
  assemble,
  createAssetLibrary,
  type DirectorForm,
  EXTRAS_BY_ARCHETYPE,
  genreFor,
  PACES,
  type ResolvedArt,
  SETTINGS,
  type SlotSpec,
} from "@retrogenie/genie";
import {
  type EditContext,
  SCHEMA_LIMITS,
  type ValidRecipe,
  validateRecipe,
} from "@retrogenie/schema";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkPlayable } from "../apps/api/src/play-check";
import { readRecipeDir } from "./health-kit";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE_CTX = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: cartridgeSizeFns } as const;

// The six shelf games and the shoot-bats pattern: the base templates of the genres.
function loadCtx(): EditContext {
  const files = [
    ...readRecipeDir(join(ROOT, "templates", "shelf")),
    ...readRecipeDir(join(ROOT, "templates", "patterns")).filter((file) =>
      ["shoot-bats", "dash-escape", "rival-race"].includes(file.id),
    ),
  ];
  const catalog: { id: string; recipe: ValidRecipe }[] = [];
  for (const file of files) {
    const result = validateRecipe(file.json, BASE_CTX);
    if (!result.ok) throw new Error(`${file.file} is not valid`);
    catalog.push({ id: file.id, recipe: result.value });
  }
  return { catalog, limits: SCHEMA_LIMITS, sizeFns: cartridgeSizeFns };
}

const CTX = loadCtx();
const LIBRARY: AssetLibrary = createAssetLibrary(
  JSON.parse(
    readFileSync(join(ROOT, "packages", "genie", "generated", "asset-library.json"), "utf8"),
  ),
);

// Every library sprite that draws something, in id order. A blank sprite is never offered as art.
const VISIBLE: readonly string[] = [...LIBRARY.sprites]
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .filter(([, sprite]) =>
    sprite.frames.some((frame) =>
      frame.some((tile) => (LIBRARY.tiles.get(tile) ?? []).some((row) => /[1-3]/.test(row))),
    ),
  )
  .map(([id]) => id);
// A sprite for a slot: the slot's size, and a role the slot wants (a sprite with no role fits any).
const pick = (spec: SlotSpec, index: number): string => {
  const fits = VISIBLE.filter((id) => {
    const sprite = LIBRARY.sprites.get(id);
    return (
      sprite !== undefined &&
      sprite.size === spec.sizes[0] &&
      (sprite.roles.length === 0 || sprite.roles.some((role) => spec.roles.includes(role)))
    );
  });
  return fits[index % fits.length] ?? spec.fallback;
};

const caseArb = fc.constantFrom(...ARCHETYPES).chain((archetype) =>
  fc.record({
    archetype: fc.constant(archetype),
    setting: fc.constantFrom(...SETTINGS),
    pace: fc.constantFrom(...PACES),
    extras: fc.subarray([...EXTRAS_BY_ARCHETYPE[archetype]], {
      maxLength: Math.min(2, EXTRAS_BY_ARCHETYPE[archetype].length),
    }),
    goalCount: fc.integer({ min: 5, max: 50 }),
    seed: fc.integer({ min: 0, max: 0xffffffff }),
    picks: fc.array(fc.nat({ max: 1000 }), { minLength: 4, maxLength: 4 }),
  }),
);

describe("genre health", () => {
  it("DIR-P1 every assembled game is valid and playable", () => {
    fc.assert(
      fc.property(caseArb, (sample) => {
        const genre = genreFor(sample.archetype);
        const [heroPick = 0, goodPick = 0, badPick = 0, shotPick = 0] = sample.picks;
        // Two slots may draw the same sprite here. The resolver never does that, and the game
        // must still be valid if it happens.
        const art: ResolvedArt = {
          hero: pick(genre.slots.hero, heroPick),
          good: pick(genre.slots.good, goodPick),
          bad: pick(genre.slots.bad, badPick),
          shot: genre.slots.shot === undefined ? null : pick(genre.slots.shot, shotPick),
        };
        const form: DirectorForm = {
          intent: "new_game",
          archetype: sample.archetype,
          setting: sample.setting,
          title: "Prop Game",
          hero: "",
          good: "",
          bad: "",
          shot: "",
          counterLabel: "score",
          extras: sample.extras,
          pace: sample.pace,
          goalCount: sample.goalCount,
          say: "",
          refusalReason: "",
          refusalOffer: "",
        };

        const result = assemble({
          form,
          art,
          seed: sample.seed,
          ctx: CTX,
          library: LIBRARY,
          playCheck: checkPlayable,
        });
        expect(result).toMatchObject({ ok: true });
        if (!result.ok) return;

        expect(validateRecipe(result.recipe, CTX).ok).toBe(true);
        expect(genre.invariants(result.recipe)).toBeNull();
        expect(checkPlayable(result.recipe)).toEqual({ ok: true });
      }),
      { numRuns: 60 },
    );
  });
});

// The feel of the two room genres, measured with the engine (D-111, phase 3). The numbers in
// genres/dodger.ts and genres/race.ts come from the same runs.
const BUTTONS = { right: 1, left: 2, up: 4, down: 8 } as const;
const DODGER_FORM = (pace: "calm" | "normal" | "wild"): DirectorForm => ({
  intent: "new_game",
  archetype: "dodger",
  setting: "space",
  title: "Dodge Test",
  hero: "",
  good: "",
  bad: "",
  shot: "",
  counterLabel: "score",
  extras: [],
  pace,
  goalCount: 15,
  say: "",
  refusalReason: "",
  refusalOffer: "",
});
const built = (form: DirectorForm, seed: number): ValidRecipe => {
  const genre = genreFor(form.archetype);
  const result = assemble({
    form,
    art: {
      hero: genre.slots.hero.fallback,
      good: genre.slots.good.fallback,
      bad: genre.slots.bad.fallback,
      shot: null,
    },
    seed,
    ctx: CTX,
    library: LIBRARY,
    playCheck: checkPlayable,
  });
  if (!result.ok || result.usedFallback) throw new Error(`${form.archetype}: not built as asked`);
  return result.recipe;
};
const play = (recipe: ValidRecipe, seed: number, pick: (s: GameState) => number, max: number) => {
  let state = createGame(recipe, seed);
  for (let frame = 0; frame < max && state.outcome === 0; frame += 1) {
    state = stepGame(state, pick(state)).state;
  }
  return state;
};

describe("dodger and race feel", () => {
  it("DODGER a hero who stands still loses, and one who keeps walking can win at 10 s", () => {
    // Six simple walks: a square of three sizes, both ways round. One of them has to survive.
    const walks = [30, 45, 70].flatMap((side) => [
      (s: GameState) =>
        [BUTTONS.right, BUTTONS.down, BUTTONS.left, BUTTONS.up][Math.floor(s.frame / side) % 4] ??
        0,
      (s: GameState) =>
        [BUTTONS.down, BUTTONS.right, BUTTONS.up, BUTTONS.left][Math.floor(s.frame / side) % 4] ??
        0,
    ]);
    for (const pace of ["calm", "normal", "wild"] as const) {
      for (let seed = 0; seed < 3; seed += 1) {
        const recipe = built(DODGER_FORM(pace), seed);
        expect(play(recipe, 1, () => 0, 3000).outcome, `${pace} ${seed} idle`).toBe(2);
        const winner = walks
          .map((walk) => play(recipe, 1, walk, 3000))
          .find((state) => state.outcome === 1);
        expect(winner, `${pace} ${seed} walking`).toBeDefined();
        expect(winner?.frame).toBe(600);
      }
    }
  });
  it("RACE a hero who stands still loses, and one who runs to the nearest pickup mostly wins", () => {
    const form: DirectorForm = { ...DODGER_FORM("normal"), archetype: "race", title: "Race Test" };
    const recipe = built(form, 0);
    const coins = new Set(
      recipe.entityDefs.flatMap((def, index) => (def.kind === "coin" ? [index] : [])),
    );
    const toNearest = (s: GameState): number => {
      let best: { x: number; y: number } | null = null;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const entity of s.entities) {
        if (!coins.has(entity.def)) continue;
        const distance = Math.hypot(entity.x - s.player.x, entity.y - s.player.y);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = entity;
        }
      }
      if (best === null) return 0;
      const dx = best.x - s.player.x;
      const dy = best.y - s.player.y;
      return (
        (dx > 64 ? BUTTONS.right : dx < -64 ? BUTTONS.left : 0) |
        (dy > 64 ? BUTTONS.down : dy < -64 ? BUTTONS.up : 0)
      );
    };
    expect(play(recipe, 1, () => 0, 6000).outcome).toBe(2);
    let wins = 0;
    for (let seed = 1; seed <= 12; seed += 1) {
      if (play(recipe, seed, toNearest, 6000).outcome === 1) wins += 1;
    }
    expect(wins).toBeGreaterThanOrEqual(8);
    expect(wins).toBeLessThan(13);
  });
});
