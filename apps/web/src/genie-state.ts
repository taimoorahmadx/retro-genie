// What the app remembers about a game the genie made (D-112). Pure, so Node tests cover every
// rule. The meta rides with the current game: into the next wish, into the share link and the
// shelf, and back out of a decoded cartridge.
import type { Cartridge, CartridgeGenieMeta } from "@retrogenie/cartridge";
import type { GenieReplyMeta, WishOutcome } from "./genie-client";

export type GenieState = CartridgeGenieMeta | null;

// A shelf game, a seed, or a cartridge with no meta is not genie-made.
export function genieFromCartridge(cartridge: Pick<Cartridge, "genie">): GenieState {
  return cartridge.genie ?? null;
}

// Only a game with a stored form can be rebuilt by the Director. Without one the next wish takes
// the old edit path.
export function genieToSend(state: GenieState): GenieReplyMeta | undefined {
  return state?.form === undefined ? undefined : { form: state.form, seed: state.seed };
}

// The meta after a wish ran. A Director reply replaces it. Any other change to a genie-made game
// (a preset chip, an old-path reply) keeps origin and seed but drops the form, so a later wish
// does not rebuild over that change. A brand-new game from the old path is not genie-made.
export function genieAfterWish(
  current: GenieState,
  outcome: WishOutcome,
  composing: boolean,
): GenieState {
  if (!outcome.changed) return current;
  if (outcome.genie !== undefined) {
    return { origin: "genie", seed: outcome.genie.seed, form: outcome.genie.form };
  }
  if (composing || current === null) return null;
  return { origin: "genie", seed: current.seed };
}

// The cartridge for the shelf and the share link.
export function cartridgeWithGenie<R extends Cartridge["recipe"]>(
  recipe: R,
  state: GenieState,
): Cartridge<R> {
  return state === null ? { recipe } : { recipe, genie: state };
}
