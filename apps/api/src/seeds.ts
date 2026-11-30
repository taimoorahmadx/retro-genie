import { createPatternCatalog, type PatternCatalog } from "@retrogenie/genie";
import type { EditContext, ValidRecipe } from "@retrogenie/schema";
import { SCHEMA_LIMITS, validateRecipe } from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import patternsIndex from "../../../templates/patterns/_index.json";
import autoRunSpikes from "../../../templates/patterns/auto-run-spikes.json";
import catchFalling from "../../../templates/patterns/catch-falling.json";
import dashEscape from "../../../templates/patterns/dash-escape.json";
import featherDoubleJump from "../../../templates/patterns/feather-double-jump.json";
import flapGaps from "../../../templates/patterns/flap-gaps.json";
import keyDoorMaze from "../../../templates/patterns/key-door-maze.json";
import phasePotion from "../../../templates/patterns/phase-potion.json";
import platformCoins from "../../../templates/patterns/platform-coins.json";
import powerCandyChase from "../../../templates/patterns/power-candy-chase.json";
import rivalRace from "../../../templates/patterns/rival-race.json";
import shootBats from "../../../templates/patterns/shoot-bats.json";
import candyMuncher from "../../../templates/shelf/candy-muncher.json";
import cryptCrawler from "../../../templates/shelf/crypt-crawler.json";
import ghostFlap from "../../../templates/shelf/ghost-flap.json";
import graveyardDash from "../../../templates/shelf/graveyard-dash.json";
import hauntedForest from "../../../templates/shelf/haunted-forest.json";
import pumpkinPatch from "../../../templates/shelf/pumpkin-patch.json";
import starBlaster from "../../../templates/shelf/star-blaster.json";

// Spec: arcade-shelf, task 4.1 (design C7). The genie catalog is the Pattern_Catalog: the 11
// pattern recipes, in `_index.json` order. The imports are static, so the bundle holds exactly
// these files. A test checks that this list equals the files in templates/patterns/.
// The 11 files are validated once per isolate, on first use. A broken pattern is a bug, so it throws.
const PATTERN_FILES: readonly { readonly id: string; readonly file: unknown }[] = [
  { id: "platform-coins", file: platformCoins },
  { id: "feather-double-jump", file: featherDoubleJump },
  { id: "auto-run-spikes", file: autoRunSpikes },
  { id: "flap-gaps", file: flapGaps },
  { id: "catch-falling", file: catchFalling },
  { id: "key-door-maze", file: keyDoorMaze },
  { id: "dash-escape", file: dashEscape },
  { id: "phase-potion", file: phasePotion },
  { id: "shoot-bats", file: shootBats },
  { id: "rival-race", file: rivalRace },
  { id: "power-candy-chase", file: powerCandyChase },
];

// The seven Arcade Shelf games, which level 2 of the genie switches to (D-109). The files are never
// changed: applyOps copies a catalog recipe before it edits it, so a retheme leaves the shelf alone.
const SHELF_FILES: readonly { readonly id: string; readonly file: unknown }[] = [
  { id: "haunted-forest", file: hauntedForest },
  { id: "crypt-crawler", file: cryptCrawler },
  { id: "pumpkin-patch", file: pumpkinPatch },
  { id: "ghost-flap", file: ghostFlap },
  { id: "graveyard-dash", file: graveyardDash },
  { id: "candy-muncher", file: candyMuncher },
  { id: "star-blaster", file: starBlaster },
];
let cached: EditContext | undefined;

export function seedPatternCatalog(): PatternCatalog {
  return createPatternCatalog(patternsIndex);
}

export function seedEditContext(): EditContext {
  if (cached !== undefined) return cached;
  const index = seedPatternCatalog();
  const indexIds = index.entries.map((entry) => entry.id);
  const fileIds = PATTERN_FILES.map((pattern) => pattern.id);
  if (indexIds.length !== fileIds.length || indexIds.some((id, i) => id !== fileIds[i])) {
    throw new Error("the bundled pattern files do not match templates/patterns/_index.json");
  }
  const base: EditContext = { catalog: [], limits: SCHEMA_LIMITS, sizeFns: standInSizeFns };
  const catalog: { id: string; recipe: ValidRecipe }[] = [];
  for (const pattern of PATTERN_FILES) {
    const result = validateRecipe(pattern.file, base);
    if (!result.ok) throw new Error(`bundled pattern ${pattern.id} failed validation`);
    if (result.value.templateId !== pattern.id) {
      throw new Error(`bundled pattern ${pattern.id} has a different templateId`);
    }
    catalog.push({ id: pattern.id, recipe: result.value });
  }
  // Shelf games come after the patterns, so the pattern entries keep their index order.
  for (const game of SHELF_FILES) {
    const result = validateRecipe(game.file, base);
    if (!result.ok) throw new Error(`bundled shelf game ${game.id} failed validation`);
    if (result.value.templateId !== game.id) {
      throw new Error(`bundled shelf game ${game.id} has a different templateId`);
    }
    catalog.push({ id: game.id, recipe: result.value });
  }
  cached = { ...base, catalog };
  return cached;
}
