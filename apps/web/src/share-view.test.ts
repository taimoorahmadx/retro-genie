// Tests for the share view model (design C10). Pure Node, no DOM.
// Spec: cartridge-format, task 1.7. Requirements 5.1, 5.2, 5.5, 5.6.
import {
  buildFragmentLink,
  buildSeedLink,
  type Cartridge,
  encodeCartridge,
  QR_MAX_LINK_CHARS,
  toShareText,
} from "@retrogenie/cartridge";
import type { ValidRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { QR_TOO_LONG, TOO_BIG_TO_SHARE } from "./cartridge-lines";
import type { Seed } from "./seed-catalog";
import { buildShareView, createSeedMatcher } from "./share-view";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

const BASE = "https://example.com/";
const { seeds } = loadLegacySeeds();

function seedCartridge(id: string): Cartridge {
  const seed = seeds.find((entry) => entry.id === id);
  if (!seed) throw new Error(`seed ${id} is missing`);
  return { recipe: seed.recipe };
}

function linkFor(cartridge: Cartridge, base: string): string {
  const encoded = encodeCartridge(cartridge);
  if (!encoded.ok) throw new Error("test cartridge must encode");
  return buildFragmentLink(base, toShareText(encoded.value.bytes));
}

describe("a game whose link fits a QR code", () => {
  const cartridge = seedCartridge("crypt-crawler");

  it("shows the whole fragment link and the QR (R5.1, R5.5)", () => {
    const link = linkFor(cartridge, BASE);
    // Precondition from the design's measurements: this seed stays under the QR cap.
    expect(link.length).toBeLessThanOrEqual(QR_MAX_LINK_CHARS);
    const view = buildShareView(cartridge, BASE);
    expect(view.link).toBe(link);
    expect(view.showQr).toBe(true);
  });

  it("replaces an existing fragment of the app address", () => {
    const view = buildShareView(cartridge, `${BASE}#c=old`);
    expect(view.link).toBe(linkFor(cartridge, BASE));
  });

  it("carries the title as plain text", () => {
    expect(buildShareView(cartridge, BASE).title).toBe(cartridge.recipe.title);
  });

  it("keeps markup in a title literal", () => {
    const tricky: Cartridge = { recipe: { ...cartridge.recipe, title: "<b>x</b>" } };
    const view = buildShareView(tricky, BASE);
    expect(view.title).toBe("<b>x</b>");
    expect(view.link).not.toBeNull();
  });
});

describe("a link above the QR cap (R5.6)", () => {
  it("keeps the link, hides the QR, and says the link is too long", () => {
    const cartridge = seedCartridge("haunted-forest-runner");
    const link = linkFor(cartridge, BASE);
    expect(link.length).toBeGreaterThan(QR_MAX_LINK_CHARS);
    const view = buildShareView(cartridge, BASE);
    expect(view.link).toBe(link);
    expect(view.showQr).toBe(false);
    expect(view.line).toBe(QR_TOO_LONG);
    expect(view.title).toBe(cartridge.recipe.title);
  });

  it("counts the whole link, so a long base alone can push a small game over the cap", () => {
    const cartridge = seedCartridge("crypt-crawler");
    const longBase = `https://example.com/${"a".repeat(400)}/`;
    const view = buildShareView(cartridge, longBase);
    expect(view.link).toBe(linkFor(cartridge, longBase));
    expect((view.link ?? "").length).toBeGreaterThan(QR_MAX_LINK_CHARS);
    expect(view.showQr).toBe(false);
    expect(view.line).toBe(QR_TOO_LONG);
  });

  it("hides the QR for a base with a non-ASCII character", () => {
    const view = buildShareView(seedCartridge("crypt-crawler"), "https://exämple.com/");
    expect(view.link).not.toBeNull();
    expect(view.showQr).toBe(false);
    expect(view.line).toBe(QR_TOO_LONG);
  });
});

describe("a game that is too big to share (R5.2)", () => {
  it("shows no link and no QR when encoding fails", () => {
    const broken = { recipe: { title: 5 } } as unknown as Cartridge;
    expect(buildShareView(broken, BASE)).toMatchObject({
      link: null,
      showQr: false,
      line: TOO_BIG_TO_SHARE,
    });
  });
});

// Seed links. Spec: arcade-shelf, task 4.4. Requirements 5.3, 5.4; design C9.
// templates/shelf is filled later, so frozen legacy recipes stand in for shipped games.
describe("sharing a shipped shelf game as a seed link", () => {
  const SHIPPED_ID = "crypt-crawler";
  const shipped = seeds.find((entry) => entry.id === SHIPPED_ID);
  if (!shipped) throw new Error(`seed ${SHIPPED_ID} is missing`);
  const shippedSeed: Seed = {
    id: shipped.id,
    title: shipped.title,
    recipe: shipped.recipe,
    shipped: true,
  };
  const matcher = createSeedMatcher([shippedSeed]);

  function changedTitle(): ValidRecipe {
    return { ...shipped?.recipe, title: "Changed" } as ValidRecipe;
  }

  it("the matcher returns the Shelf_Id of an unmodified shipped game (R5.3)", () => {
    expect(matcher(shippedSeed.recipe)).toBe(SHIPPED_ID);
  });

  it("the matcher compares canonical bytes, so an equal copy matches (R5.3)", () => {
    const copy = JSON.parse(JSON.stringify(shippedSeed.recipe)) as ValidRecipe;
    expect(copy).not.toBe(shippedSeed.recipe);
    expect(matcher(copy)).toBe(SHIPPED_ID);
  });

  it("the matcher ignores key order, which canonical bytes do too", () => {
    const entries = Object.entries(shippedSeed.recipe).reverse();
    const reordered = Object.fromEntries(entries) as ValidRecipe;
    expect(matcher(reordered)).toBe(SHIPPED_ID);
  });

  it("the matcher returns null for a one-field change, even the title (R5.4)", () => {
    expect(matcher(changedTitle())).toBeNull();
  });

  it("the matcher returns null for a game that is not in the shipped list (R5.4)", () => {
    const other = seeds.find((entry) => entry.id === "haunted-forest-runner");
    if (!other) throw new Error("seed haunted-forest-runner is missing");
    expect(matcher(other.recipe)).toBeNull();
  });

  it("a matcher over no games matches nothing", () => {
    expect(createSeedMatcher([])(shippedSeed.recipe)).toBeNull();
  });

  it("a matcher over several games finds the right id", () => {
    const second = seeds.find((entry) => entry.id === "haunted-forest-runner");
    if (!second) throw new Error("seed haunted-forest-runner is missing");
    const both = createSeedMatcher([
      { id: second.id, title: second.title, recipe: second.recipe, shipped: true },
      shippedSeed,
    ]);
    expect(both(shippedSeed.recipe)).toBe(SHIPPED_ID);
    expect(both(second.recipe)).toBe(second.id);
  });

  it("an unmodified shipped game gives a seed link with a QR (R5.3)", () => {
    const cartridge: Cartridge = { recipe: shippedSeed.recipe };
    const view = buildShareView(cartridge, BASE, matcher(cartridge.recipe));
    expect(view.link).toBe(buildSeedLink(BASE, SHIPPED_ID));
    expect(view.link).toBe(`${BASE}#seed=${SHIPPED_ID}`);
    expect(view.showQr).toBe(true);
    expect(view.line).toBeNull();
    expect(view.title).toBe(shippedSeed.recipe.title);
  });

  it("the seed link replaces an existing fragment of the app address (R5.3)", () => {
    const view = buildShareView({ recipe: shippedSeed.recipe }, `${BASE}#c=old`, SHIPPED_ID);
    expect(view.link).toBe(`${BASE}#seed=${SHIPPED_ID}`);
  });

  it("the seed link is short, far under the QR cap, so no encoding is needed", () => {
    const view = buildShareView({ recipe: shippedSeed.recipe }, BASE, SHIPPED_ID);
    expect((view.link ?? "").length).toBeLessThanOrEqual(QR_MAX_LINK_CHARS);
  });

  it("a seed link for a game too big for #c= still shares, because no cartridge is encoded", () => {
    const broken = { recipe: { title: 5 } } as unknown as Cartridge;
    const view = buildShareView(broken, BASE, SHIPPED_ID);
    expect(view.link).toBe(buildSeedLink(BASE, SHIPPED_ID));
    expect(view.showQr).toBe(true);
  });

  it("a one-field change takes the #c= path with the D-90 rules (R5.4)", () => {
    const cartridge: Cartridge = { recipe: changedTitle() };
    const view = buildShareView(cartridge, BASE, matcher(cartridge.recipe));
    expect(view.link).toBe(linkFor(cartridge, BASE));
    expect(view.link).not.toContain("#seed=");
    expect(view.title).toBe("Changed");
    const length = (view.link ?? "").length;
    expect(view.showQr).toBe(length <= QR_MAX_LINK_CHARS);
    expect(view.line).toBe(length <= QR_MAX_LINK_CHARS ? null : QR_TOO_LONG);
  });

  it("an unshipped game gives the #c= path (R5.4)", () => {
    const cartridge = seedCartridge("haunted-forest-runner");
    const view = buildShareView(cartridge, BASE, matcher(cartridge.recipe));
    expect(view.link).toBe(linkFor(cartridge, BASE));
    expect(view.showQr).toBe(false);
    expect(view.line).toBe(QR_TOO_LONG);
  });

  it("a null or missing seedId runs the #c= path unchanged (R5.4)", () => {
    const cartridge: Cartridge = { recipe: shippedSeed.recipe };
    const expected = buildShareView(cartridge, BASE);
    expect(buildShareView(cartridge, BASE, null)).toEqual(expected);
    expect(buildShareView(cartridge, BASE, undefined)).toEqual(expected);
    expect(expected.link).toBe(linkFor(cartridge, BASE));
  });

  it("a too-big recipe with no seedId still shows the too-big line (R5.4)", () => {
    const broken = { recipe: { title: 5 } } as unknown as Cartridge;
    expect(buildShareView(broken, BASE, null)).toMatchObject({
      link: null,
      showQr: false,
      line: TOO_BIG_TO_SHARE,
    });
  });

  it("a seed link keeps the D-90 QR check: a long base hides the QR (R5.3)", () => {
    const longBase = `https://example.com/${"a".repeat(1800)}/`;
    const view = buildShareView({ recipe: shippedSeed.recipe }, longBase, SHIPPED_ID);
    expect(view.link).toBe(buildSeedLink(longBase, SHIPPED_ID));
    expect(view.showQr).toBe(false);
    expect(view.line).toBe(QR_TOO_LONG);
  });

  it("a seed link keeps the D-90 QR check: a non-ASCII base hides the QR (R5.3)", () => {
    const view = buildShareView({ recipe: shippedSeed.recipe }, "https://exämple.com/", SHIPPED_ID);
    expect(view.link).toBe(buildSeedLink("https://exämple.com/", SHIPPED_ID));
    expect(view.showQr).toBe(false);
    expect(view.line).toBe(QR_TOO_LONG);
  });
});
