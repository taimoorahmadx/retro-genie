// Spec: ai-edit-pipeline, task 1.8. Requirements 7.1, 7.5, 7.6 (design C9 "Drawer").
// Smoke test of the six preset chips the drawer shows. The drawer sends a chip's label as the wish,
// so each label must work on the device with no network. Uses only genie-client exports, so no
// DOM and no new helper module is assumed.
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { standInSizeFns } from "@retrogenie/schema/stand-in";
import { describe, expect, it, vi } from "vitest";
import { canSend, handleWish, type WishDeps } from "./genie-client";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

const TEXT_LENGTH_MAX = 60;

// Chip label (as the drawer shows it) and the fixed line from the design C9 table.
// appliesOnSeed is false for "Double jump": design C2 makes that preset return null on all four seeds
// (two are four_way, one has no gravity, one already has both abilities).
const CHIPS = [
  { label: "Haunted forest", line: "Boo! The forest feels haunted now.", appliesOnSeed: true },
  { label: "Double jump", line: "Done! Your hero can double jump now.", appliesOnSeed: false },
  { label: "Low gravity", line: "Whoosh! Everything floats a little more.", appliesOnSeed: true },
  { label: "Faster enemies", line: "Eek! The baddies zoom faster now.", appliesOnSeed: true },
  { label: "More coins", line: "Ooh, shiny! More coins are on the way.", appliesOnSeed: true },
  { label: "Spooky palette", line: "The colors went spooky. Lovely!", appliesOnSeed: true },
] as const;

const { seeds } = loadLegacySeeds();
const catalog = seeds.map((seed) => ({ id: seed.id, recipe: seed.recipe }));

// Offline, with a post that must never run: a chip is a preset, so the network is not needed.
function offlineDeps(post: WishDeps["post"]): WishDeps {
  return {
    ctx: { catalog, limits: SCHEMA_LIMITS, sizeFns: standInSizeFns },
    online: () => false,
    post,
    timeoutMs: 15_000,
  };
}

describe("drawer preset chips", () => {
  it("lists six chips with distinct labels", () => {
    expect(CHIPS).toHaveLength(6);
    expect(new Set(CHIPS.map((chip) => chip.label)).size).toBe(6);
  });

  for (const chip of CHIPS.filter((c) => c.appliesOnSeed)) {
    it(`"${chip.label}" is applied offline as a preset on at least one seed, with its fixed line`, async () => {
      const post = vi.fn<WishDeps["post"]>();
      const outcomes = [];
      for (const seed of seeds) {
        outcomes.push(await handleWish(chip.label, seed.recipe, offlineDeps(post)));
      }
      const changed = outcomes.filter((outcome) => outcome.changed);
      expect(changed.length).toBeGreaterThanOrEqual(1);
      for (const outcome of changed) {
        expect(outcome).toMatchObject({ source: "preset", say: chip.line });
        expect(outcome.say.length).toBeLessThanOrEqual(TEXT_LENGTH_MAX);
      }
      // A seed where the chip would change nothing is not an error and not a network call.
      expect(post).not.toHaveBeenCalled();
    });
  }

  it('"Double jump" is handled offline: the preset changes no seed (design C2), with no network call', async () => {
    const chip = CHIPS[1];
    expect(chip.label).toBe("Double jump");
    expect(chip.line.length).toBeLessThanOrEqual(TEXT_LENGTH_MAX);
    const post = vi.fn<WishDeps["post"]>();
    for (const seed of seeds) {
      const outcome = await handleWish(chip.label, seed.recipe, offlineDeps(post));
      // The preset matches but yields null on every seed, so the recipe stays as it was.
      expect(outcome.changed).toBe(false);
      expect(outcome.recipe).toBe(seed.recipe);
      expect(outcome.say.length).toBeGreaterThan(0);
      expect(outcome.say.length).toBeLessThanOrEqual(TEXT_LENGTH_MAX);
    }
    expect(post).not.toHaveBeenCalled();
  });

  it("a chip label is a non-blank wish, so send would be enabled for it", () => {
    for (const chip of CHIPS) {
      expect(canSend(chip.label, false)).toBe(true);
      expect(canSend(chip.label, true)).toBe(false);
    }
  });
});
