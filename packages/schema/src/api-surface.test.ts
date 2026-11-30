// Pins the public API of @retrogenie/schema: the exact runtime export names, and an index.ts that
// is a list of named re-exports with no `export *`, so a new export is a deliberate edit here.
// Spec: game-schema-and-template-system, task 6.2. Requirements 4.18, 14.1.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as schemaIndex from "./index";

const EXPECTED_RUNTIME_EXPORTS = [
  "ABILITIES",
  "AIM_MODES",
  "ACTIONS",
  "BEHAVIORS",
  "CONDITIONS",
  "CONTROL_ABILITIES",
  "CONTROL_STYLES",
  "ENGINE_IDS",
  "ENTITY_KINDS",
  "ERROR_CODES",
  "FIXED_RANGES",
  "KIND_BEHAVIORS",
  "KIND_ROLES",
  "LABEL_STYLE_IDS",
  "LOSE_GOALS",
  "PALETTE_IDS",
  "ROLES",
  "SCHEMA_LIMITS",
  "SFX_PRESET_IDS",
  "SUPPORT_MATRIX",
  "TRIGGERS",
  "WIN_GOALS",
  "applyOps",
  "deepFreeze",
  "validateRecipe",
];

const source = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
const code = source
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("//"))
  .join("\n");

describe("@retrogenie/schema public API", () => {
  it("exports exactly the listed runtime names", () => {
    expect(Object.keys(schemaIndex).sort()).toEqual([...EXPECTED_RUNTIME_EXPORTS].sort());
  });

  it("has no `export *` in src/index.ts", () => {
    expect(code).not.toMatch(/export\s*\*/);
  });

  it("is only named re-exports: every export statement is `export { ... } from`", () => {
    const statements = code.match(/^export\b[^;]*;/gm) ?? [];
    expect(statements.length).toBeGreaterThan(0);
    for (const statement of statements) {
      expect(statement, statement).toMatch(/^export\s*\{[^}]*\}\s*from\s*"\.\/[a-z-]+";$/);
    }
  });

  it("declares nothing of its own in src/index.ts", () => {
    expect(code).not.toMatch(/^\s*(const|let|var|function|class|interface|enum)\s/m);
    expect(code).not.toMatch(/^\s*export\s+(const|let|var|function|class|interface|enum|type)\s/m);
  });

  it("lists every runtime export by name in the source", () => {
    for (const name of EXPECTED_RUNTIME_EXPORTS) {
      expect(code, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  it("exports no test helper or stand-in", () => {
    expect(code).not.toMatch(/stand-in|\.\/testing|generated/);
  });
});
