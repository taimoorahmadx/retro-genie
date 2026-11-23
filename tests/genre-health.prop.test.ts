// DIR-P1: whatever the Director asks for, the game that the assembler returns is a valid recipe,
// meets its genre's invariants, and passes the same headless play check that the route uses.
// Spec: none. Vibe-coded in the Director rework (D-111), phase 2.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cartridgeSizeFns } from "@retrogenie/cartridge";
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
    ...readRecipeDir(join(ROOT, "templates", "patterns")).filter(
      (file) => file.id === "shoot-bats",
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

// Every library sprite that draws something, by size. A blank sprite is never offered as art.
const SPRITES: Readonly<Record<8 | 16, readonly string[]>> = (() => {
  const bySize: Record<8 | 16, string[]> = { 8: [], 16: [] };
  for (const [id, sprite] of [...LIBRARY.sprites].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const visible = sprite.frames.some((frame) =>
      frame.some((tile) => (LIBRARY.tiles.get(tile) ?? []).some((row) => /[1-3]/.test(row))),
    );
    if (visible) bySize[sprite.size].push(id);
  }
  return bySize;
})();

const pick = (size: 8 | 16, index: number): string => {
  const ids = SPRITES[size];
  return ids[index % ids.length] ?? "";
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
        const art: ResolvedArt = {
          hero: pick(genre.slots.hero.size, heroPick),
          good: pick(genre.slots.good.size, goodPick),
          bad: pick(genre.slots.bad.size, badPick),
          shot: genre.slots.shot === undefined ? null : pick(genre.slots.shot.size, shotPick),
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
