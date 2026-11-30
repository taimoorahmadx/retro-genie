// Spec: ai-edit-pipeline, task 1.7. Requirements 4.11, 7.1, 7.3 to 7.7 (design C9).
// Pure wish handler: no DOM access, no throw. The app passes in the post function, the online
// check, and the timeout, so Node tests can drive every branch with fake timers.
import {
  GENIE_DONE_LINE,
  GenieHttpResponse,
  type GenieLevel,
  matchPreset,
} from "@retrogenie/genie";
import { applyOps, type EditContext, type ValidRecipe } from "@retrogenie/schema";

// The level the request allows (D-125). Compose is the home screen's "Wish a Game": the genie may
// build a whole new game. Edit is the drawer inside an open game: it only remixes that game.
export type WishMode = "edit" | "compose";
const MAX_LEVEL: Readonly<Record<WishMode, GenieLevel>> = { edit: 1, compose: 3 };

// These lines are not exported from @retrogenie/genie (only GENIE_DONE_LINE is), so the web app
// keeps its own copies. They match genie-lines.ts and design C9 word for word.
const OFFLINE_LINE = "The genie is napping. Try a quick wish below!";
const FAILED_LINE = "The spirits lost the signal. Try again?";
const OPS_REJECTED_LINE = "My magic fizzled. Try wishing another way?";
const RATE_LIMITED_LINE = "The genie needs a breather. Try again soon.";
const TOO_BIG_LINE = "That wish is too big for me. Try a smaller one?";
const EMPTY_WISH_LINE = "Whisper me a wish first!";

// Preset wishes, keyed by the normalized text that matchPreset accepts. The matcher returns ops
// only, so the line comes from this table. A preset wish missing here gets GENIE_DONE_LINE.
const PRESET_LINES: Readonly<Record<string, string>> = {
  "haunted forest": "Boo! The forest feels haunted now.",
  "spooky forest": "Boo! The forest feels haunted now.",
  "double jump": "Done! Your hero can double jump now.",
  "jump twice": "Done! Your hero can double jump now.",
  "double jumping": "Done! Your hero can double jump now.",
  "low gravity": "Whoosh! Everything floats a little more.",
  "lower gravity": "Whoosh! Everything floats a little more.",
  floaty: "Whoosh! Everything floats a little more.",
  "faster enemies": "Eek! The baddies zoom faster now.",
  "fast enemies": "Eek! The baddies zoom faster now.",
  "speed up enemies": "Eek! The baddies zoom faster now.",
  "more coins": "Ooh, shiny! More coins are on the way.",
  "extra coins": "Ooh, shiny! More coins are on the way.",
  "add coins": "Ooh, shiny! More coins are on the way.",
  "spooky palette": "The colors went spooky. Lovely!",
  "spooky colors": "The colors went spooky. Lovely!",
  "spooky colours": "The colors went spooky. Lovely!",
};

// The form and seed of a game the Director made, as the route sends them back and as the next
// wish sends them in. The form is opaque here: the route validates it again (D-112).
export interface GenieReplyMeta {
  readonly form: Readonly<Record<string, unknown>>;
  readonly seed: number;
}
export interface WishDeps {
  readonly ctx: EditContext;
  readonly online: () => boolean;
  readonly post: (
    body: string,
    signal: AbortSignal,
  ) => Promise<{ status: number; json(): Promise<unknown> }>;
  readonly timeoutMs: number;
}

export type WishOutcome =
  | {
      readonly changed: true;
      readonly recipe: ValidRecipe;
      readonly say: string;
      readonly source: "preset" | "genie";
      readonly level: GenieLevel;
      // Set only when the Director built or rebuilt the game.
      readonly genie?: GenieReplyMeta;
    }
  | {
      readonly changed: false;
      readonly recipe: ValidRecipe;
      readonly say: string;
      readonly offer?: string;
      readonly reason: "empty" | "offline" | "refused" | "failed";
    };

export interface WishRunner {
  run(
    wish: string,
    recipe: ValidRecipe,
    genie?: GenieReplyMeta,
    mode?: WishMode,
  ): Promise<WishOutcome | null>;
  isPending(): boolean;
}

const unchanged = (
  recipe: ValidRecipe,
  reason: "empty" | "offline" | "refused" | "failed",
  say: string,
  offer?: string,
): WishOutcome =>
  offer === undefined
    ? { changed: false, recipe, say, reason }
    : { changed: false, recipe, say, offer, reason };

// Same normalization as matchPreset, so a wish that matches a preset always finds its line.
const normalize = (wish: string): string => wish.toLowerCase().trim().replace(/\s+/g, " ");

function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max);
}

async function runWish(
  wish: string,
  recipe: ValidRecipe,
  deps: WishDeps,
  genie: GenieReplyMeta | undefined,
  mode: WishMode,
): Promise<WishOutcome> {
  if (wish.trim() === "") return unchanged(recipe, "empty", EMPTY_WISH_LINE);

  const presetOps = matchPreset(wish, recipe);
  if (presetOps !== null) {
    const applied = applyOps(recipe, presetOps, deps.ctx);
    if (!applied.ok) return unchanged(recipe, "failed", OPS_REJECTED_LINE);
    const say = PRESET_LINES[normalize(wish)] ?? GENIE_DONE_LINE;
    return { changed: true, recipe: applied.value, say, source: "preset", level: 1 };
  }

  if (!deps.online()) return unchanged(recipe, "offline", OFFLINE_LINE);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs);
  // Racing against the abort makes the timeout work even if post ignores the signal.
  const timedOut = new Promise<never>((_resolve, reject) => {
    controller.signal.addEventListener("abort", () => reject(new Error("timeout")), {
      once: true,
    });
  });
  const body = JSON.stringify({
    wish,
    recipe,
    maxLevel: MAX_LEVEL[mode],
    ...(genie === undefined ? {} : { genie }),
  });

  let status: number;
  let json: unknown;
  try {
    const response = await Promise.race([deps.post(body, controller.signal), timedOut]);
    status = response.status;
    if (status === 200) json = await response.json();
  } catch {
    return unchanged(recipe, "failed", FAILED_LINE);
  } finally {
    clearTimeout(timer);
  }

  if (status === 429) return unchanged(recipe, "failed", RATE_LIMITED_LINE);
  if (status === 400 || status === 413) return unchanged(recipe, "failed", TOO_BIG_LINE);
  if (status !== 200) return unchanged(recipe, "failed", FAILED_LINE);

  const parsed = GenieHttpResponse.safeParse(json);
  if (!parsed.success || "error" in parsed.data) return unchanged(recipe, "failed", FAILED_LINE);
  const reply = parsed.data;

  if (reply.refusal !== null) {
    return unchanged(recipe, "refused", reply.refusal.reason, reply.refusal.offer);
  }

  const applied = applyOps(recipe, reply.ops, deps.ctx);
  if (!applied.ok) return unchanged(recipe, "failed", OPS_REJECTED_LINE);

  const modelLine = reply.say.trim();
  const say = modelLine === "" ? GENIE_DONE_LINE : clip(modelLine, deps.ctx.limits.textLengthMax);
  const made =
    reply.genie === undefined
      ? {}
      : { genie: { form: { ...reply.genie.form }, seed: reply.genie.seed } };
  return {
    changed: true,
    recipe: applied.value,
    say,
    source: "genie",
    level: reply.level,
    ...made,
  };
}

// Never throws: any unexpected error becomes the signal line with the recipe unchanged (design C9).
export async function handleWish(
  wish: string,
  recipe: ValidRecipe,
  deps: WishDeps,
  genie?: GenieReplyMeta,
  mode: WishMode = "edit",
): Promise<WishOutcome> {
  try {
    return await runWish(wish, recipe, deps, genie, mode);
  } catch {
    return unchanged(recipe, "failed", FAILED_LINE);
  }
}

// The pending flag is pure state. It is set before the first await, so a second run in the same
// tick sees it and returns null without touching the matcher or the route (R7.7).
export function createWishRunner(deps: WishDeps): WishRunner {
  let pending = false;
  return {
    isPending: () => pending,
    async run(wish, recipe, genie, mode) {
      if (pending) return null;
      pending = true;
      try {
        return await handleWish(wish, recipe, deps, genie, mode);
      } finally {
        pending = false;
      }
    },
  };
}

// The send button is enabled only for non-blank text while no wish is pending.
export function canSend(text: string, pending: boolean): boolean {
  return !pending && text.trim() !== "";
}
