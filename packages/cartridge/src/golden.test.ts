// Golden bytes: pins the full envelope and the id of one fixed cartridge that has a lineage, so
// an fflate upgrade or a change of compression level that alters any byte fails here (D-26).
// The test only reads fixtures/golden.json. It never writes it: scripts/write-golden.ts does, once,
// and a human reviews that diff.
// Spec: cartridge-format, task 1.3. Requirement 2.9.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fromShareText, toShareText } from "./base64url";
import { cartridgeId } from "./cartridge-id";
import { encodeCartridge } from "./encode";
import type { Cartridge } from "./types";

function readFixture(name: string): unknown {
  const path = fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url));
  return JSON.parse(readFileSync(path, "utf8"));
}

const input = readFixture("golden-cartridge.json") as Cartridge;
const golden = readFixture("golden.json") as { shareText: string; id: string };

describe("golden fixture files", () => {
  it("has an input fixture that is a seed recipe with a lineage", () => {
    expect(Object.keys(input).sort()).toEqual(["lineage", "recipe"]);
    expect(input.recipe.templateId).toBe("crypt-crawler");
    expect(input.lineage?.generation).toBeGreaterThanOrEqual(1);
    expect(input.lineage?.parentId).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(input.lineage?.rootId).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("has a golden.json with exactly shareText and id", () => {
    expect(Object.keys(golden).sort()).toEqual(["id", "shareText"]);
    expect(golden.shareText).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(golden.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });
});

describe("golden bytes", () => {
  it("encodes the fixture to the pinned envelope Share_Text", () => {
    const result = encodeCartridge(input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(toShareText(result.value.bytes)).toBe(golden.shareText);
    }
  });

  it("gives the fixture the pinned id", () => {
    const result = encodeCartridge(input);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.id).toBe(golden.id);
    }
    const direct = cartridgeId(input);
    expect(direct.ok ? direct.value : null).toBe(golden.id);
  });

  it("pins an envelope that starts with the header RGC, 1, 0", () => {
    const bytes = fromShareText(golden.shareText);
    expect(bytes.ok).toBe(true);
    if (bytes.ok) {
      expect(Array.from(bytes.value.subarray(0, 5))).toEqual([0x52, 0x47, 0x43, 1, 0]);
      expect(toShareText(bytes.value)).toBe(golden.shareText);
    }
  });

  it("encodes the same bytes on a second call", () => {
    const first = encodeCartridge(input);
    const second = encodeCartridge(input);
    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.value.bytes).toEqual(first.value.bytes);
    }
  });

  it("keeps the input fixture unchanged by encoding", () => {
    const before = structuredClone(input);
    encodeCartridge(input);
    expect(input).toEqual(before);
  });
});
