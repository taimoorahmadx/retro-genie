// Pins the public API of @retrogenie/engines: the exact runtime export names, and an index.ts that
// has no `export *`, so a new export is a deliberate edit here.
// Spec: game-schema-and-template-system, task 6.2. Requirements 7.1, 14.1.
import { readFileSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { CompiledGame, GameState } from "./index";
import * as enginesIndex from "./index";

const EXPECTED_RUNTIME_EXPORTS = [
  "compileRecipe",
  "createGame",
  "hashGameState",
  "renderGame",
  "rngNext",
  "simulation",
  "stepGame",
];

const source = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
const code = source
  .split("\n")
  .filter((line) => !line.trimStart().startsWith("//"))
  .join("\n");

describe("@retrogenie/engines public API", () => {
  it("exports exactly the listed runtime names", () => {
    expect(Object.keys(enginesIndex).sort()).toEqual([...EXPECTED_RUNTIME_EXPORTS].sort());
  });

  it("has no `export *` in src/index.ts", () => {
    expect(code).not.toMatch(/export\s*\*/);
  });

  it("re-exports by name: every `export { ... }` statement names a module", () => {
    const statements = code.match(/^export\s*\{[^}]*\}[^;]*;/gm) ?? [];
    expect(statements.length).toBeGreaterThan(0);
    for (const statement of statements) {
      expect(statement, statement).toMatch(/\}\s*from\s*"(\.\/[a-z-]+|@retrogenie\/console)";$/);
    }
  });

  it("lists every runtime export by name in the source", () => {
    for (const name of EXPECTED_RUNTIME_EXPORTS) {
      expect(code, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });

  it("exports no test kit, testing entry, or internal version word", () => {
    expect(code).not.toMatch(/entity-test-kit|\.\/testing/);
    expect(code).not.toMatch(/HASH_VERSION|ENGINE_VERSION/);
  });

  it("exports the CompiledGame and GameState types", () => {
    expectTypeOf<CompiledGame>().toBeObject();
    expectTypeOf<GameState>().toBeObject();
    expect(true).toBe(true);
  });
});
