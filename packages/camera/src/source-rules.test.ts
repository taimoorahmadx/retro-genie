// Source rules for packages/camera: the non-test files in src/ never import @retrogenie/schema and
// never hardcode a seed art slot id. The scan reads the files as text.
// Spec: camera-to-sprite, task 1.4. Requirement 4.2.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC_DIR = fileURLToPath(new URL(".", import.meta.url));

const SCHEMA_IMPORT = /["'`]@retrogenie\/schema(?:\/[^"'`]*)?["'`]/;
const SEED_SLOT_LITERAL = /["'`](?:hero_art|kid_art|cat_art|crawler_art)["'`]/;

const sourceFiles = (): string[] =>
  readdirSync(SRC_DIR)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .sort();

const readSource = (name: string): string => readFileSync(`${SRC_DIR}${name}`, "utf8");

describe("camera source rules (R4.2)", () => {
  it("finds the non-test source files, including the module under test", () => {
    const files = sourceFiles();
    expect(files).toContain("sprite-ops.ts");
    expect(files).toContain("index.ts");
    expect(files).toContain("photo-to-sprite.ts");
    expect(files.some((name) => name.endsWith(".test.ts"))).toBe(false);
  });

  it("imports nothing from @retrogenie/schema in any src file", () => {
    const offenders = sourceFiles().filter((name) => SCHEMA_IMPORT.test(readSource(name)));
    expect(offenders).toEqual([]);
  });

  it("has no string literal of a seed art slot id in any src file", () => {
    const offenders = sourceFiles().filter((name) => SEED_SLOT_LITERAL.test(readSource(name)));
    expect(offenders).toEqual([]);
  });

  it("the scan patterns do catch the violations they look for", () => {
    for (const line of [
      `import { applyOps } from "@retrogenie/schema";`,
      `import { standInSizeFns } from '@retrogenie/schema/stand-in';`,
      `const m = await import("@retrogenie/schema");`,
      `export type { Recipe } from "@retrogenie/schema";`,
    ]) {
      expect(SCHEMA_IMPORT.test(line), line).toBe(true);
    }
    for (const line of [
      `const slot = "hero_art";`,
      `const slot = 'kid_art';`,
      "const slot = `cat_art`;",
      `const slot = "crawler_art";`,
    ]) {
      expect(SEED_SLOT_LITERAL.test(line), line).toBe(true);
    }
    expect(SCHEMA_IMPORT.test(`import { LIMITS } from "@retrogenie/console";`)).toBe(false);
    expect(SEED_SLOT_LITERAL.test(`const slot = options.slotId ?? player.artSlot;`)).toBe(false);
  });
});
