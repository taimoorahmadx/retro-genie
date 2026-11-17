// Pins the JSON Schema data export and its wiring: the module reads the generated file and never
// calls Zod, the package export points to it, the build script is registered, and the old stub is
// gone. No new dependency was added.
// Spec: game-schema-and-template-system, task 4.7. Requirements 6.1, 6.2.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { opListJsonSchema, recipeJsonSchema } from "./json-schema";

const DRAFT = "https://json-schema.org/draft/2020-12/schema";
const fromHere = (relative: string): URL => new URL(relative, import.meta.url);
const readText = (relative: string): string => readFileSync(fromHere(relative), "utf8");
const readJson = (relative: string) => JSON.parse(readText(relative)) as Record<string, unknown>;
const asRecord = (value: unknown): Record<string, unknown> => value as Record<string, unknown>;

describe("json-schema data export (R6.2)", () => {
  it("exports the recipe document equal to the generated file", () => {
    expect(recipeJsonSchema).toEqual(readJson("./generated/json-schema.json").recipe);
  });

  it("exports the op list document equal to the generated file", () => {
    expect(opListJsonSchema).toEqual(readJson("./generated/json-schema.json").ops);
  });

  it("names the draft in $schema on both documents", () => {
    expect(asRecord(recipeJsonSchema).$schema).toBe(DRAFT);
    expect(asRecord(opListJsonSchema).$schema).toBe(DRAFT);
  });

  it("exports plain data that survives a JSON round trip", () => {
    expect(JSON.parse(JSON.stringify(recipeJsonSchema))).toEqual(recipeJsonSchema);
    expect(JSON.parse(JSON.stringify(opListJsonSchema))).toEqual(opListJsonSchema);
  });

  it("never calls Zod: the module imports only the generated JSON file", () => {
    const source = readText("./json-schema.ts");
    expect(source).toContain("generated/json-schema.json");
    expect(source).not.toMatch(/from\s+["']zod["']/);
    expect(source).not.toMatch(/toJSONSchema|toJsonSchema/);
    expect(source).not.toMatch(/from\s+["']\.\/(recipe|ops|json-schema-build)["']/);
  });
});

describe("json-schema wiring", () => {
  const pkg = () => readJson("../package.json");

  it("maps the ./json-schema export to src/json-schema.ts", () => {
    const entry = asRecord(asRecord(pkg().exports)["./json-schema"]);
    expect(entry.types).toBe("./src/json-schema.ts");
    expect(entry.default).toBe("./src/json-schema.ts");
  });

  it("deletes the src/generated/index.ts stub", () => {
    expect(existsSync(fromHere("./generated/index.ts"))).toBe(false);
  });

  it("registers the build:json-schema script and keeps test and typecheck", () => {
    const scripts = asRecord(pkg().scripts);
    expect(typeof scripts["build:json-schema"]).toBe("string");
    expect(scripts["build:json-schema"]).toContain("build-json-schema");
    expect(scripts.test).toBe("vitest run");
    expect(scripts.typecheck).toBe("tsc -p tsconfig.json");
  });

  it("adds no dependency", () => {
    expect(Object.keys(asRecord(pkg().dependencies)).sort()).toEqual([
      "@retrogenie/console",
      "zod",
    ]);
    expect(Object.keys(asRecord(pkg().devDependencies)).sort()).toEqual([
      "@types/node",
      "fast-check",
    ]);
    expect(Object.keys(asRecord(pkg().peerDependencies)).sort()).toEqual(["fast-check"]);
  });

  it("turns on resolveJsonModule in tsconfig.json", () => {
    const tsconfig = readJson("../tsconfig.json");
    expect(asRecord(tsconfig.compilerOptions).resolveJsonModule).toBe(true);
  });

  it("points the README line to src/json-schema.ts", () => {
    const readme = readText("../README.md");
    expect(readme).toContain("src/json-schema.ts");
    expect(readme).not.toContain("src/generated/index.ts");
  });

  it("has a thin build script that calls writeJsonSchemaFile and sets a failure exit code", () => {
    const script = readText("../scripts/build-json-schema.ts");
    expect(script).toContain("writeJsonSchemaFile");
    expect(script).toContain("generated/json-schema.json");
    expect(script).toMatch(/exitCode/);
  });
});
