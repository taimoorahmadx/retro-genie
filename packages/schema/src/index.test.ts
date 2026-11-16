// Pins the public entry: it exports the validator, its types, and the error list, and nothing
// that could build a ValidRecipe without running the validator, or that belongs to the stand-in
// or testing entries.
// Spec: game-schema-and-template-system, task 3.2. Requirements 4.18.
import { readFileSync } from "node:fs";
import type { Result } from "@retrogenie/console";
import { describe, expect, expectTypeOf, it } from "vitest";
import { ERROR_CODES as errorsModuleCodes } from "./errors";
import type {
  EditContext,
  EditError,
  ErrorCode,
  SizeFns,
  TemplateCatalog,
  ValidationResult,
  ValidRecipe,
} from "./index";
import * as schemaIndex from "./index";
import { SCHEMA_LIMITS } from "./limits";
import type { Recipe } from "./recipe";
import { standInSizeFns } from "./stand-in";
import { validateRecipe as validateFromModule } from "./validate";

describe("index exports (R4.18)", () => {
  it("exports validateRecipe, the same function as the validate module", () => {
    expect(typeof schemaIndex.validateRecipe).toBe("function");
    expect(schemaIndex.validateRecipe).toBe(validateFromModule);
  });
  it("exports ERROR_CODES, the same list as the errors module", () => {
    expect(schemaIndex.ERROR_CODES).toBe(errorsModuleCodes);
  });
  it("still exports the vocabulary", () => {
    expect(schemaIndex.SUPPORT_MATRIX).toBeDefined();
    expect(schemaIndex.ENGINE_IDS).toBeDefined();
  });
  it("validateRecipe works through the index", () => {
    const r = schemaIndex.validateRecipe(null, {
      catalog: [],
      limits: SCHEMA_LIMITS,
      sizeFns: standInSizeFns,
    });
    expect(r.ok).toBe(false);
  });
  it("keeps ok, err, and editError internal", () => {
    for (const name of ["ok", "err", "editError"]) {
      expect(Object.keys(schemaIndex), name).not.toContain(name);
    }
  });
  it("exports nothing from the stand-in or testing entries", () => {
    for (const name of [
      "standInSizeFns",
      "arbRecipe",
      "arbHostile",
      "arbEditOps",
      "arbMalformedOps",
    ]) {
      expect(Object.keys(schemaIndex), name).not.toContain(name);
    }
    const source = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/stand-in/);
    expect(source).not.toMatch(/\.\/testing/);
  });
  it("exports no cast or constructor of ValidRecipe", () => {
    const names = Object.keys(schemaIndex);
    expect(
      names.filter((name) => /valid.?recipe/i.test(name) && name !== "validateRecipe"),
    ).toEqual([]);
  });
});

describe("index types (R4.18)", () => {
  it("ValidRecipe is a Recipe, but a plain Recipe is not a ValidRecipe", () => {
    expectTypeOf<ValidRecipe>().toExtend<Recipe>();
    expectTypeOf<Recipe>().not.toExtend<ValidRecipe>();
    expect(true).toBe(true);
  });
  it("ValidationResult is the console Result of a ValidRecipe or the entry list (D-82)", () => {
    expectTypeOf<ValidationResult>().toEqualTypeOf<Result<ValidRecipe, readonly EditError[]>>();
    expect(true).toBe(true);
  });
  it("EditContext holds a catalog, the limits, and the size functions", () => {
    expectTypeOf<EditContext["catalog"]>().toEqualTypeOf<TemplateCatalog>();
    expectTypeOf<EditContext["limits"]>().toEqualTypeOf<typeof SCHEMA_LIMITS>();
    expectTypeOf<EditContext["sizeFns"]>().toEqualTypeOf<SizeFns>();
    expect(true).toBe(true);
  });
  it("SizeFns takes a recipe and returns a number", () => {
    expectTypeOf<SizeFns["decompressed"]>().toEqualTypeOf<(recipe: Recipe) => number>();
    expectTypeOf<SizeFns["encoded"]>().toEqualTypeOf<(recipe: Recipe) => number>();
    expect(true).toBe(true);
  });
  it("TemplateCatalog is a plain list of an id and a ValidRecipe", () => {
    expectTypeOf<TemplateCatalog>().toEqualTypeOf<readonly { id: string; recipe: ValidRecipe }[]>();
    expect(true).toBe(true);
  });
  it("EditError and ErrorCode are exported", () => {
    expectTypeOf<EditError["code"]>().toEqualTypeOf<ErrorCode>();
    expectTypeOf<ErrorCode>().toExtend<string>();
    expect(true).toBe(true);
  });
});
