import path from "node:path";
import { fileURLToPath } from "node:url";
import { LIMITS, PALETTES } from "@retrogenie/console";
import { describe, expect, it } from "vitest";
import { listConsoleAssetsTool } from "./list-console-assets";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("../../../..", import.meta.url)));
const CTX = { repoRoot: REPO_ROOT };

interface AssetEntry {
  id: string;
  kind: string;
  size?: number;
  tags: string[];
}

interface ListPayload {
  limits: Record<string, unknown>;
  palettes: string[];
  assets: AssetEntry[];
  total: number;
}

function parsePayload(res: Awaited<ReturnType<typeof listConsoleAssetsTool.run>>): ListPayload {
  expect(res.isError).not.toBe(true);
  return JSON.parse((res.content[0] as { type: "text"; text: string }).text) as ListPayload;
}

describe("list_console_assets tool", () => {
  it("returns limits from LIMITS, palette ids, and assets with id, kind, size, tags (default limit 50)", async () => {
    const payload = parsePayload(await listConsoleAssetsTool.run({}, CTX));

    expect(payload.limits).toEqual(LIMITS);
    expect(payload.palettes).toEqual(PALETTES.map((p) => p.id));
    expect(payload.assets.length).toBeLessThanOrEqual(50);
    expect(payload.assets.length).toBeGreaterThan(0);
    expect(payload.total).toBeGreaterThanOrEqual(payload.assets.length);

    const sprite = payload.assets.find((a) => a.kind === "sprite");
    expect(sprite).toBeDefined();
    if (sprite) {
      expect(typeof sprite.id).toBe("string");
      expect(typeof sprite.size).toBe("number");
      expect(Array.isArray(sprite.tags)).toBe(true);
    }
  });

  it("filters by kind and tag", async () => {
    const tilesets = parsePayload(await listConsoleAssetsTool.run({ kind: "tileset" }, CTX));
    expect(tilesets.assets.length).toBeGreaterThan(0);
    expect(tilesets.assets.every((a) => a.kind === "tileset")).toBe(true);
    expect(tilesets.total).toBe(tilesets.assets.length);

    const heroes = parsePayload(
      await listConsoleAssetsTool.run({ kind: "sprite", tag: "hero" }, CTX),
    );
    expect(heroes.assets.length).toBeGreaterThan(0);
    expect(heroes.assets.every((a) => a.kind === "sprite" && a.tags.includes("hero"))).toBe(true);
  });

  it("honors limit up to maximum 200 and reports total as the full match count", async () => {
    const limited = parsePayload(await listConsoleAssetsTool.run({ limit: 5 }, CTX));
    expect(limited.assets).toHaveLength(5);
    expect(limited.total).toBeGreaterThan(5);

    const max = parsePayload(await listConsoleAssetsTool.run({ limit: 200 }, CTX));
    expect(max.assets.length).toBeLessThanOrEqual(200);
    expect(max.total).toBe(limited.total);
  });

  it("rejects out-of-range limit values", async () => {
    const tooHigh = await listConsoleAssetsTool.run({ limit: 201 }, CTX);
    expect(tooHigh.isError).toBe(true);

    const tooLow = await listConsoleAssetsTool.run({ limit: 0 }, CTX);
    expect(tooLow.isError).toBe(true);
  });

  it("returns an empty list and total 0 when a tag has no match, not an error", async () => {
    const payload = parsePayload(
      await listConsoleAssetsTool.run({ tag: "nonexistent_tag_xyz_123" }, CTX),
    );
    expect(payload.assets).toEqual([]);
    expect(payload.total).toBe(0);
  });
});

