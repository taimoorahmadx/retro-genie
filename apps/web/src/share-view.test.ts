// Tests for the share view model (design C10). Pure Node, no DOM.
// Spec: cartridge-format, task 1.7. Requirements 5.1, 5.2, 5.5, 5.6.
import {
  buildFragmentLink,
  type Cartridge,
  encodeCartridge,
  QR_MAX_LINK_CHARS,
  toShareText,
} from "@retrogenie/cartridge";
import { describe, expect, it } from "vitest";
import { QR_TOO_LONG, TOO_BIG_TO_SHARE } from "./cartridge-lines";
import { buildShareView } from "./share-view";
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
