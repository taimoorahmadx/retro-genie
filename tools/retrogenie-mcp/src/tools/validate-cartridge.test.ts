import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeCartridge, toShareText } from "@retrogenie/cartridge";
import type { Recipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { validateCartridgeTool } from "./validate-cartridge";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("../../../..", import.meta.url)));
const CTX = { repoRoot: REPO_ROOT };

function loadShelfRecipe(file: string): Recipe {
  const raw = readFileSync(path.join(REPO_ROOT, "templates", "shelf", file), "utf8");
  return JSON.parse(raw) as Recipe;
}

describe("validate_cartridge tool", () => {
  it("returns ok for every shelf template by templateId and by recipe", async () => {
    const shelfFiles = readdirSync(path.join(REPO_ROOT, "templates", "shelf"))
      .filter((name) => name.endsWith(".json"))
      .sort();
    expect(shelfFiles.length).toBeGreaterThan(0);

    for (const file of shelfFiles) {
      const templateId = file.replace(/\.json$/, "");
      const byId = await validateCartridgeTool.run({ templateId }, CTX);
      expect(byId.isError).not.toBe(true);
      const idPayload = JSON.parse((byId.content[0] as { type: "text"; text: string }).text);
      expect(idPayload.ok).toBe(true);

      const recipe = loadShelfRecipe(file);
      const byRecipe = await validateCartridgeTool.run({ recipe }, CTX);
      expect(byRecipe.isError).not.toBe(true);
      const recipePayload = JSON.parse(
        (byRecipe.content[0] as { type: "text"; text: string }).text,
      );
      expect(recipePayload.ok).toBe(true);
    }
  });

  it("returns error paths for an unknown entity kind and an oversized level", async () => {
    const base = loadShelfRecipe("candy-muncher.json");
    const badKind = structuredClone(base) as unknown as Record<string, unknown>;
    const defs = badKind.entityDefs as Array<Record<string, unknown>>;
    if (defs[0]) {
      defs[0].kind = "bogus_kind";
    }

    const kindRes = await validateCartridgeTool.run({ recipe: badKind }, CTX);
    expect(kindRes.isError).not.toBe(true);
    const kindPayload = JSON.parse((kindRes.content[0] as { type: "text"; text: string }).text);
    expect(kindPayload.ok).toBe(false);
    expect(Array.isArray(kindPayload.errors)).toBe(true);
    expect(
      (kindPayload.errors as Array<{ path: string }>).some((e) => e.path.includes("entityDefs")),
    ).toBe(true);

    const bigLevel = structuredClone(base) as unknown as Record<string, unknown>;
    const levels = bigLevel.levels as Array<Record<string, unknown>>;
    if (levels[0]) {
      levels[0].width = 999;
    }

    const levelRes = await validateCartridgeTool.run({ recipe: bigLevel }, CTX);
    expect(levelRes.isError).not.toBe(true);
    const levelPayload = JSON.parse((levelRes.content[0] as { type: "text"; text: string }).text);
    expect(levelPayload.ok).toBe(false);
    expect(
      (levelPayload.errors as Array<{ path: string }>).some((e) => e.path.includes("levels")),
    ).toBe(true);
  });

  it("returns a tool error when zero or multiple input forms are provided", async () => {
    const noneRes = await validateCartridgeTool.run({}, CTX);
    expect(noneRes.isError).toBe(true);

    const recipe = loadShelfRecipe("candy-muncher.json");
    const bothRes = await validateCartridgeTool.run({ templateId: "candy-muncher", recipe }, CTX);
    expect(bothRes.isError).toBe(true);
  });

  it("returns a decode error without throwing on tampered shareText", async () => {
    const recipe = loadShelfRecipe("candy-muncher.json");
    const encoded = encodeCartridge({ recipe });
    expect(encoded.ok).toBe(true);
    if (!encoded.ok) return;

    const shareText = toShareText(encoded.value.bytes);
    const tampered = `${shareText.slice(0, 8)}${shareText[8] === "A" ? "B" : "A"}${shareText.slice(9)}`;

    const res = await validateCartridgeTool.run({ shareText: tampered }, CTX);
    expect(res.isError).not.toBe(true);
    const payload = JSON.parse((res.content[0] as { type: "text"; text: string }).text);
    expect(payload.ok).toBe(false);
    expect(typeof payload.code).toBe("string");
  });

  it("rejects templateId with path traversal or slashes", async () => {
    const traversal = await validateCartridgeTool.run({ templateId: "../candy-muncher" }, CTX);
    expect(traversal.isError).toBe(true);

    const slashed = await validateCartridgeTool.run({ templateId: "shelf/candy-muncher" }, CTX);
    expect(slashed.isError).toBe(true);
  });
});
