import { applyOps, type EditOp } from "@retrogenie/schema";
import { assemble } from "./assemble";
import type { AssetLibrary } from "./asset-library";
import { carryOver } from "./carry-over";
import {
  type Archetype,
  type DirectorForm,
  DirectorFormSchema,
  directorJsonSchema,
  type Extra,
  NOUN_BLOCKLIST,
  parseDirectorReply,
  type SanitizedForm,
  SETTINGS,
  type Setting,
  sanitizeForm,
} from "./director";
import { buildDirectorUser, DIRECTOR_SYSTEM_PROMPT } from "./director-prompt";
import {
  PIPELINE_REFUSAL_OFFER,
  PIPELINE_REFUSAL_REASON,
  REMIX_REFUSAL_OFFER,
  REMIX_REFUSAL_REASON,
} from "./genie-lines";
import { genreFor } from "./genres/index";
import type { ArtNote, GenreDef, SlotName } from "./genres/types";
import { wishWords } from "./pattern-select";
import { findNounFor, labelOf, resolveArt } from "./resolve-art";
import { runGenie } from "./run-genie";
import { buildSay } from "./say-line";
import { archetypeFromWish } from "./shelf-games";
import { decodeSpriteIndex } from "./sprite-index";
import {
  DEFAULT_LIMITS,
  type Embedder,
  type GenieDeps,
  type GenieErrorCode,
  type GenieInput,
  type GenieLevel,
  type GenieResult,
  type LlmAdapter,
  type RunMeta,
} from "./types";

// The wish pipeline of D-111: the Director fills a form, code resolves the art, a Genre Function
// builds the game, and the play check gates it. Level 3 compose is only the carrier of the
// finished recipe. It never throws.

export interface GenieMeta {
  readonly form: DirectorForm;
  readonly seed: number;
}

export interface WishInput extends GenieInput {
  readonly previous?: GenieMeta;
}

export interface WishDeps extends GenieDeps {
  readonly director: LlmAdapter;
  // Matches nouns to art by meaning. Absent: names and tags only.
  readonly embed?: Embedder;
  // The raw sprite-index.json, and the name of the model that embed uses. The index is used only
  // when its model is this one: vectors of two models cannot be compared.
  readonly spriteIndex?: unknown;
  readonly embedModel?: string;
}

export type WishResult = GenieResult & { readonly genie?: GenieMeta };

const DIRECTOR_CALL_MS = 10_000;
const EMBED_CALL_MS = 2_500;
const DIRECTOR_CALLS_MAX = 2;
const OFFLINE_SAY = "Quick spell cast! Try this game.";
const UNSAFE_REASON = "That wish is not for my lamp.";
const UNSAFE_OFFER = "How about a ghost who catches stars?";
const DEFAULT_GOAL = 15;

// FNV-1a, 32 bits, over the UTF-8 bytes of the lowercased and trimmed wish. The same wish always
// picks the same variant, so a reload shows the same game.
export function wishSeed(wish: string): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(wish.toLowerCase().trim())) {
    hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

// The index is decoded once per raw object and model, not once per wish.
const decoded = new WeakMap<object, Map<string, ReadonlyMap<string, Float32Array> | null>>();
function indexFor(raw: unknown, model: string | undefined) {
  if (typeof raw !== "object" || raw === null || model === undefined) return undefined;
  const byModel = decoded.get(raw) ?? new Map();
  decoded.set(raw, byModel);
  if (!byModel.has(model)) byModel.set(model, decodeSpriteIndex(raw, model));
  return byModel.get(model) ?? undefined;
}
const errorCode = (error: unknown): GenieErrorCode => {
  const kind =
    typeof error === "object" && error !== null ? (error as { kind?: unknown }).kind : undefined;
  return kind === "timeout" ? "llm_timeout" : "llm_failed";
};

const UNSAFE_WORDS: ReadonlySet<string> = new Set([
  ...NOUN_BLOCKLIST,
  "kill",
  "killing",
  "murder",
  "sex",
  "sexy",
  "nude",
  "naked",
  "porn",
  "hate",
  "nazi",
  "rape",
  "suicide",
  "drug",
  "drugs",
  "bomb",
]);

// Only the offline path needs this: with the Director down, nothing else has looked at the wish.
const looksUnsafe = (wish: string): boolean =>
  [...wishWords(wish)].some((word) => UNSAFE_WORDS.has(word));

const refusal = (reason: string, offer: string, level: GenieLevel, meta: RunMeta): WishResult => ({
  kind: "refusal",
  level,
  reason,
  offer,
  meta,
});

const failedLines = (level: GenieLevel, meta: RunMeta): WishResult =>
  refusal(PIPELINE_REFUSAL_REASON, PIPELINE_REFUSAL_OFFER, level, meta);

// ----- from a form to a game -----

interface Build {
  // The form of the game being edited. Set only for an edit.
  readonly previousForm?: DirectorForm | undefined;
  readonly sanitized: SanitizedForm;
  readonly seed: number;
  readonly level: GenieLevel;
}

async function buildGame(
  input: WishInput,
  deps: WishDeps,
  build: Build,
  meta: RunMeta,
): Promise<WishResult> {
  const { form, droppedExtras } = build.sanitized;
  const genre = genreFor(form.archetype);
  const index = indexFor(deps.spriteIndex, deps.embedModel);
  const embedMs = Math.min(EMBED_CALL_MS, input.deadlineAt - deps.now());
  const useEmbed = deps.embed !== undefined && index !== undefined && embedMs > 0;
  const resolved = await resolveArt(form, genre, deps.library, {
    ...(useEmbed && deps.embed !== undefined && index !== undefined
      ? { embed: deps.embed, index }
      : {}),
    timeoutMs: Math.max(0, embedMs),
  });
  const assembled = assemble({
    form,
    art: resolved.art,
    seed: build.seed,
    ctx: deps.ctx,
    library: deps.library,
    ...(deps.playCheck === undefined ? {} : { playCheck: deps.playCheck }),
  });
  if (!assembled.ok) return failedLines(build.level, meta);

  // A game built from the fallbacks has none of the art and none of the extras that were asked for.
  // The line must say so.
  const allNotes = assembled.usedFallback
    ? fallbackNotes(form, genre, deps.library)
    : resolved.notes;
  const allDropped: readonly Extra[] = assembled.usedFallback
    ? [...droppedExtras, ...form.extras]
    : droppedExtras;
  // An edit says what the edit did. Art and extras the player already had were reported when the
  // game was made, so they are not repeated on every follow-up.
  const before = build.previousForm;
  const notes =
    before === undefined
      ? allNotes
      : allNotes.filter((note) => NOUN_OF[note.slot](before) !== note.noun);
  const dropped =
    before === undefined ? allDropped : allDropped.filter((e) => !before.extras.includes(e));

  // The same way run-genie's judge carries a composed game: carry-over, then applyOps on the
  // current recipe. A game that does not pass here is never sent.
  const composed: EditOp = {
    type: "compose",
    recipe: { ...assembled.recipe, templateId: "composed" },
  };
  const ops = carryOver(input.recipe, [composed], null);
  const applied = applyOps(input.recipe, ops, deps.ctx);
  if (!applied.ok) return failedLines(build.level, meta);

  return {
    kind: "ops",
    level: build.level,
    ops,
    say: buildSay(form, notes, dropped),
    meta,
    genie: { form, seed: build.seed },
  };
}

const NOUN_OF: Readonly<Record<SlotName, (form: DirectorForm) => string>> = {
  hero: (form) => form.hero,
  good: (form) => form.good,
  bad: (form) => form.bad,
  shot: (form) => form.shot,
};

function fallbackNotes(form: DirectorForm, genre: GenreDef, library: AssetLibrary): ArtNote[] {
  const notes: ArtNote[] = [];
  for (const slot of ["hero", "good", "bad", "shot"] as const) {
    const spec = genre.slots[slot];
    const noun = NOUN_OF[slot](form);
    if (spec !== undefined && noun !== "") {
      notes.push({ slot, noun, used: labelOf(library, spec.fallback) });
    }
  }
  return notes;
}

// ----- the offline path -----

const DEFAULT_TITLE: Readonly<Record<Archetype, string>> = {
  catcher: "Catch Party",
  shooter: "Blast Time",
  platformer: "Hop Quest",
  runner: "Dash Dash",
  flapper: "Flap Flap",
  maze_chase: "Munch Maze",
  key_hunt: "Key Quest",
  dodger: "Dodge Drift",
  race: "Race Time",
};

// A form made from the wish alone: the archetype of its keywords, the nouns that the library has
// art for, and the first setting it names.
function formFromWish(wish: string, archetype: Archetype, deps: WishDeps): DirectorForm {
  const genre = genreFor(archetype);
  const words = [...wishWords(wish)];
  // A setting word names the place, not a thing in the game.
  const taken = new Set<string>(SETTINGS);
  const nounFor = (slot: SlotName): string => {
    const spec = genre.slots[slot];
    if (spec === undefined) return "";
    const noun = findNounFor(
      words.filter((word) => !taken.has(word)),
      spec.sizes,
      deps.library,
    );
    if (noun === null) return "";
    taken.add(noun);
    return noun;
  };
  const setting: Setting = SETTINGS.find((id) => words.includes(id)) ?? "forest";
  return {
    intent: "new_game",
    archetype,
    setting,
    title: DEFAULT_TITLE[archetype],
    hero: nounFor("hero"),
    good: nounFor("good"),
    bad: nounFor("bad"),
    shot: nounFor("shot"),
    counterLabel: "score",
    extras: [],
    pace: "normal",
    goalCount: DEFAULT_GOAL,
    say: OFFLINE_SAY,
    refusalReason: "",
    refusalOffer: "",
  };
}

// ----- the pipeline -----

// The previous game comes from the browser, so its form is checked again here. A form that does
// not pass counts as no previous game, and the edit takes the old path.
function checkedPrevious(previous: unknown): GenieMeta | undefined {
  if (typeof previous !== "object" || previous === null) return undefined;
  const { form, seed } = previous as { form?: unknown; seed?: unknown };
  const parsed = DirectorFormSchema.safeParse(form);
  if (!parsed.success) return undefined;
  if (typeof seed !== "number" || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return undefined;
  }
  return { form: parsed.data, seed };
}
export async function runWish(rawInput: WishInput, deps: WishDeps): Promise<WishResult> {
  const { previous: _unchecked, ...rest } = rawInput;
  const previous = checkedPrevious(rawInput.previous);
  const input: WishInput = previous === undefined ? rest : { ...rest, previous };
  const limits = deps.limits ?? DEFAULT_LIMITS;
  const codes: GenieErrorCode[] = [];
  let calls = 0;
  const meta = (): RunMeta => ({ calls, codes: [...codes] });
  // Remix mode (D-125): below level 3 the genie only edits the open game. It never composes.
  const remix = input.maxLevel < 3;

  try {
    // A game with no Director form (a shelf game, a shared link) is remixed by the game model at
    // level 1. The Director would only call it a new game.
    if (remix && input.previous === undefined) {
      return await runGenie(
        { ...input, maxLevel: Math.min(input.maxLevel, 2) as GenieLevel },
        deps,
      );
    }
    let form: DirectorForm | null = null;
    while (form === null && calls < DIRECTOR_CALLS_MAX) {
      const remaining = input.deadlineAt - deps.now();
      if (calls === 0 ? remaining <= 0 : remaining < limits.minRetryMs) break;
      calls += 1;
      try {
        const text = await deps.director(
          {
            system: DIRECTOR_SYSTEM_PROMPT,
            user: buildDirectorUser({
              wish: input.wish,
              previousForm: input.previous?.form ?? null,
              remix,
            }),
          },
          directorJsonSchema(),
          Math.min(DIRECTOR_CALL_MS, remaining),
        );
        form = parseDirectorReply(text);
        if (form === null) codes.push("bad_reply");
      } catch (error) {
        codes.push(errorCode(error));
      }
    }

    if (form === null) return await offline(input, deps, meta());

    let sanitized = sanitizeForm(form);
    const clean = sanitized.form;
    if (clean.intent === "refuse") {
      const reason = clean.refusalReason === "" ? PIPELINE_REFUSAL_REASON : clean.refusalReason;
      const offer = clean.refusalOffer === "" ? PIPELINE_REFUSAL_OFFER : clean.refusalOffer;
      return refusal(reason, offer, 2, meta());
    }
    // Remix of a Director game: the genre is fixed. Another genre is a new game, which is wished
    // from the home screen. The same genre is an edit, whatever intent the Director chose.
    if (remix && input.previous !== undefined) {
      if (clean.archetype !== input.previous.form.archetype) {
        return refusal(REMIX_REFUSAL_REASON, REMIX_REFUSAL_OFFER, 1, meta());
      }
      sanitized = { ...sanitized, form: { ...clean, intent: "edit" } };
    }
    const isEdit = sanitized.form.intent === "edit";
    if ((isEdit && input.previous === undefined) || (!isEdit && input.maxLevel < 3)) {
      return await runGenie(
        { ...input, maxLevel: Math.min(input.maxLevel, 2) as GenieLevel },
        deps,
      );
    }
    const seed = input.previous?.seed ?? wishSeed(input.wish);
    return await buildGame(
      input,
      deps,
      {
        sanitized,
        seed,
        level: isEdit ? 1 : 3,
        previousForm: isEdit ? input.previous?.form : undefined,
      },
      meta(),
    );
  } catch {
    return { kind: "no_reply", meta: meta() };
  }
}

// The Director gave nothing usable. A keyword in the wish still makes a game from the library's
// art. A wish with no keyword, or an unsafe one, never does (D-109).
async function offline(input: WishInput, deps: WishDeps, meta: RunMeta): Promise<WishResult> {
  if (looksUnsafe(input.wish)) return refusal(UNSAFE_REASON, UNSAFE_OFFER, 2, meta);
  const archetype = archetypeFromWish(input.wish);
  if (archetype === null) return { kind: "no_reply", meta };
  if (input.maxLevel < 3) {
    return runGenie({ ...input, maxLevel: Math.min(input.maxLevel, 2) as GenieLevel }, deps);
  }
  const sanitized = sanitizeForm(formFromWish(input.wish, archetype, deps));
  const seed = input.previous?.seed ?? wishSeed(input.wish);
  return await buildGame(input, deps, { sanitized, seed, level: 3 }, meta);
}
