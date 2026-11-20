// Round trip of the four seed recipes through encode and decode, and the size of their links.
// Spec: cartridge-format, task 1.4. Requirements 2.10, 5.1, 5.2.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toShareText } from "./base64url";
import { decodeCartridge } from "./decode";
import { encodeCartridge } from "./encode";
import { FRAGMENT_LINK_MAX_CHARS, shareDecision } from "./share-link";

const SEED_NAMES = [
  "cat-pizza-race",
  "crypt-crawler",
  "falling-pumpkins",
  "haunted-forest-runner",
] as const;

// A host of the length the design assumes (30 characters).
const BASE = "https://retrogenie.example.dev/";

function loadSeed(name: string): Record<string, unknown> {
  const url = new URL(`../../../templates/${name}.json`, import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Record<string, unknown>;
}

describe("seed recipes: encode then decode", () => {
  it.each(SEED_NAMES)("%s decodes back to an equal cartridge with the same id", (name) => {
    const recipe = loadSeed(name);
    const encoded = encodeCartridge({ recipe });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) {
      return;
    }
    const fromBytes = decodeCartridge(encoded.value.bytes);
    expect(fromBytes.ok).toBe(true);
    if (fromBytes.ok) {
      expect(fromBytes.value.cartridge).toEqual({ recipe });
      expect(fromBytes.value.id).toBe(encoded.value.id);
    }
    const fromText = decodeCartridge(toShareText(encoded.value.bytes));
    expect(fromText).toEqual(fromBytes);
  });

  it.each(SEED_NAMES)("%s has a Share_Text within FRAGMENT_LINK_MAX_CHARS", (name) => {
    const encoded = encodeCartridge({ recipe: loadSeed(name) });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) {
      return;
    }
    const text = toShareText(encoded.value.bytes);
    expect(text.length).toBeLessThanOrEqual(FRAGMENT_LINK_MAX_CHARS);
    expect(shareDecision(text, BASE).link).not.toBeNull();
  });

  it("prints the byte, Share_Text, and link lengths of every seed", () => {
    const rows: string[] = [];
    for (const name of SEED_NAMES) {
      const encoded = encodeCartridge({ recipe: loadSeed(name) });
      expect(encoded.ok).toBe(true);
      if (!encoded.ok) {
        continue;
      }
      const text = toShareText(encoded.value.bytes);
      const decision = shareDecision(text, BASE);
      rows.push(
        `${name}: envelope ${encoded.value.bytes.length} bytes, Share_Text ${text.length} chars, ` +
          `link ${decision.link?.length ?? "none"} chars, qr ${decision.qr}`,
      );
    }
    console.log(`Seed cartridge sizes:\n${rows.join("\n")}`);
    expect(rows.length).toBe(SEED_NAMES.length);
  });
});
