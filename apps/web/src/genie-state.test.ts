// D-112: the meta of a genie-made game, kept with the current game.
import type { Cartridge } from "@retrogenie/cartridge";
import type { ValidRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import type { GenieReplyMeta, WishOutcome } from "./genie-client";
import { cartridgeWithGenie, genieAfterWish, genieFromCartridge, genieToSend } from "./genie-state";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

const recipe: ValidRecipe = (loadLegacySeeds().seeds[0] as { recipe: ValidRecipe }).recipe;
const made: GenieReplyMeta = { form: { archetype: "shooter", hero: "wizard" }, seed: 77 };

const changed = (
  extra: { genie?: GenieReplyMeta; source?: "preset" | "genie" } = {},
): WishOutcome => ({
  changed: true,
  recipe,
  say: "Done!",
  source: extra.source ?? "genie",
  level: 1,
  ...(extra.genie === undefined ? {} : { genie: extra.genie }),
});
const unchanged: WishOutcome = { changed: false, recipe, say: "Nope", reason: "failed" };

describe("genieAfterWish", () => {
  it("stores the meta of a reply that has genie", () => {
    expect(genieAfterWish(null, changed({ genie: made }), true)).toEqual({
      origin: "genie",
      seed: 77,
      form: made.form,
    });
  });
  it("replaces the old meta with the new reply", () => {
    const old = { origin: "genie", seed: 1, form: { a: 1 } } as const;
    expect(genieAfterWish(old, changed({ genie: made }), false)?.seed).toBe(77);
  });
  it("keeps origin and seed but drops the form after a preset edit", () => {
    const current = { origin: "genie", seed: 77, form: made.form } as const;
    const next = genieAfterWish(current, changed({ source: "preset" }), false);
    expect(next).toEqual({ origin: "genie", seed: 77 });
    expect(next?.form).toBeUndefined();
  });
  it("drops the form after an old-path reply with no genie", () => {
    const current = { origin: "genie", seed: 5, form: made.form } as const;
    expect(genieAfterWish(current, changed(), false)).toEqual({ origin: "genie", seed: 5 });
  });
  it("does not make a plain game genie-made", () => {
    expect(genieAfterWish(null, changed({ source: "preset" }), false)).toBeNull();
  });
  it("clears the meta when a new old-path game is composed", () => {
    const current = { origin: "genie", seed: 5, form: made.form } as const;
    expect(genieAfterWish(current, changed(), true)).toBeNull();
  });
  it("leaves the meta alone when the wish changed nothing", () => {
    const current = { origin: "genie", seed: 5, form: made.form } as const;
    expect(genieAfterWish(current, unchanged, false)).toBe(current);
  });
});

describe("genieToSend", () => {
  it("sends form and seed", () => {
    expect(genieToSend({ origin: "genie", seed: 77, form: made.form })).toEqual(made);
  });
  it("sends nothing without a form, so the old path runs", () => {
    expect(genieToSend({ origin: "genie", seed: 77 })).toBeUndefined();
    expect(genieToSend(null)).toBeUndefined();
  });
});

describe("loading a game", () => {
  it("clears the meta for a cartridge with none (shelf, seed, plain link)", () => {
    expect(genieFromCartridge({ recipe } as Cartridge)).toBeNull();
  });
  it("restores the meta from a cartridge that has it", () => {
    const genie = { origin: "genie", seed: 3 } as const;
    const cartridge: Cartridge = { recipe, genie };
    expect(genieFromCartridge(cartridge)).toEqual(genie);
  });
  it("puts the meta into the cartridge only when present", () => {
    expect(cartridgeWithGenie(recipe, null)).toEqual({ recipe });
    expect(cartridgeWithGenie(recipe, { origin: "genie", seed: 3 })).toEqual({
      recipe,
      genie: { origin: "genie", seed: 3 },
    });
  });
});
