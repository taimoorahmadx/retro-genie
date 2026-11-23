import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LABEL_STYLE_IDS, PALETTE_IDS } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { createAssetLibrary } from "./asset-library";
import { SETTINGS } from "./director";
import { SETTING_TABLE } from "./settings";

const LIBRARY = createAssetLibrary(
  JSON.parse(
    readFileSync(
      fileURLToPath(new URL("../generated/asset-library.json", import.meta.url)),
      "utf8",
    ),
  ),
);
const TILESETS = new Set(LIBRARY.tileOrder.map((id) => id.split(".")[0]));

describe("SETTING_TABLE", () => {
  it("has a row for every setting, keyed by its own id", () => {
    expect(Object.keys(SETTING_TABLE).sort()).toEqual([...SETTINGS].sort());
    for (const id of SETTINGS) expect(SETTING_TABLE[id].id).toBe(id);
  });
  it("uses console palette ids", () => {
    for (const id of SETTINGS) expect(PALETTE_IDS).toContain(SETTING_TABLE[id].palette);
  });
  it("uses known label style ids", () => {
    for (const id of SETTINGS) {
      expect(LABEL_STYLE_IDS as readonly string[]).toContain(SETTING_TABLE[id].labelStyle);
    }
  });
  it("uses tilesets that the asset library has", () => {
    for (const id of SETTINGS) expect(TILESETS.has(SETTING_TABLE[id].tileset)).toBe(true);
  });
});
