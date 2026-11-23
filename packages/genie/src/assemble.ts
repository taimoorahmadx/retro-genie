import { applyOps, type EditContext, type Recipe, type ValidRecipe } from "@retrogenie/schema";
import type { AssetLibrary } from "./asset-library";
import type { DirectorForm } from "./director";
import { reskinTiles, skinOps, titleOp } from "./genres/common";
import { genreFor } from "./genres/index";
import type { GenreDef, ResolvedArt } from "./genres/types";
import { fallbackArt } from "./resolve-art";
import { reTheme } from "./retheme";
import { SETTING_TABLE } from "./settings";
import type { PlayVerdict } from "./types";

// Builds the game for a form (D-111). The genre writes the ops, the same checks that guard every
// other edit judge them, and the headless play check has the last word. When a try fails, the
// next variant is tried, then the fallback art with no extras, then the bare base. The genie never
// asks the model to fix a game.

export interface AssembleInput {
  readonly form: DirectorForm;
  readonly art: ResolvedArt;
  readonly seed: number;
  readonly ctx: EditContext;
  readonly library: AssetLibrary;
  readonly playCheck?: (recipe: ValidRecipe) => PlayVerdict;
}

export type AssembleResult =
  | {
      readonly ok: true;
      readonly recipe: ValidRecipe;
      readonly variant: number;
      readonly usedFallback: boolean;
    }
  | { readonly ok: false; readonly reason: string };

type Tried =
  | { readonly ok: true; readonly recipe: ValidRecipe }
  | { readonly ok: false; readonly reason: string };

type Built =
  | { readonly ok: true; readonly recipe: ValidRecipe; readonly variant: number }
  | { readonly ok: false; readonly reason: string };

// One build of one variant, through every check.
function tryVariant(
  genre: GenreDef,
  work: Recipe,
  input: AssembleInput,
  form: DirectorForm,
  art: ResolvedArt,
  variant: number,
): Tried {
  try {
    const ops = genre.build({
      form,
      art,
      setting: SETTING_TABLE[form.setting],
      base: work,
      library: input.library,
      variant,
    });
    const themed = reTheme(ops, { base: work, library: input.library }, { newTitle: null });
    const applied = applyOps(work, themed, input.ctx);
    if (!applied.ok) {
      return {
        ok: false,
        reason: `the ops were rejected (${applied.error[0]?.code ?? "unknown"})`,
      };
    }
    const broken = genre.invariants(applied.value);
    if (broken !== null) return { ok: false, reason: broken };
    if (input.playCheck !== undefined) {
      const verdict = input.playCheck(applied.value);
      if (!verdict.ok) return { ok: false, reason: verdict.reason };
    }
    return { ok: true, recipe: applied.value };
  } catch {
    return { ok: false, reason: "the genre crashed" };
  }
}

// Every variant of the genre, starting at seed % variants. The first that passes wins.
function tryAll(
  genre: GenreDef,
  work: Recipe,
  input: AssembleInput,
  form: DirectorForm,
  art: ResolvedArt,
): Built {
  let last: Built = { ok: false, reason: "no variant" };
  const start = input.seed % genre.variants;
  for (let step = 0; step < genre.variants; step += 1) {
    const variant = (start + step) % genre.variants;
    const tried = tryVariant(genre, work, input, form, art, variant);
    if (tried.ok) return { ok: true, recipe: tried.recipe, variant };
    last = tried;
  }
  return last;
}

export function assemble(input: AssembleInput): AssembleResult {
  const genre = genreFor(input.form.archetype);
  const template = input.ctx.catalog.find((entry) => entry.id === genre.baseTemplateId);
  if (template === undefined)
    return { ok: false, reason: `no base template ${genre.baseTemplateId}` };
  const prepared = genre.prepare === undefined ? template.recipe : genre.prepare(template.recipe);
  // The setting's ground, walls and floor, before any op is built or checked.
  const work = reskinTiles(
    prepared,
    SETTING_TABLE[input.form.setting],
    input.library,
    genre.tileRoles,
    input.seed,
  );

  const first = tryAll(genre, work, input, input.form, input.art);
  if (first.ok) {
    return { ok: true, recipe: first.recipe, variant: first.variant, usedFallback: false };
  }

  // The wish asked for something that did not make a game: the genre's own art, no extras, normal pace.
  const plain: DirectorForm = { ...input.form, pace: "normal", extras: [] };
  const second = tryAll(genre, work, input, plain, fallbackArt(genre));
  if (second.ok) {
    return { ok: true, recipe: second.recipe, variant: second.variant, usedFallback: true };
  }

  // The base itself, with only the title and the look.
  try {
    const bare = applyOps(
      work,
      [titleOp(input.form.title), ...skinOps(SETTING_TABLE[input.form.setting])],
      input.ctx,
    );
    if (bare.ok) return { ok: true, recipe: bare.value, variant: 0, usedFallback: true };
  } catch {
    // Falls through to the failure below.
  }
  return { ok: false, reason: first.reason };
}
