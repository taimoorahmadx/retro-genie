// Pins the JSON Schema build functions in memory: generation, serialization, the file writer, and
// the file check. The build script is a thin wrapper and is never run here. A throwaway schema
// stands in for a construct the export cannot represent.
// Spec: game-schema-and-template-system, task 4.7. Requirements 6.1, 6.3, 6.4, 6.5.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  checkGeneratedFile,
  generateJsonSchemaDocuments,
  serializeJsonSchemaDocuments,
  writeJsonSchemaFile,
} from "./json-schema-build";
import { SCHEMA_LIMITS } from "./limits";
import { OpListSchema } from "./ops";

const DRAFT = "https://json-schema.org/draft/2020-12/schema";
const GENERATED_PATH = fileURLToPath(new URL("./generated/json-schema.json", import.meta.url));

let dir = "";
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "retrogenie-json-schema-"));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const asRecord = (value: unknown): Record<string, unknown> => value as Record<string, unknown>;

// Collects every node that declares `type: "object"`, at any depth.
const collectObjects = (node: unknown, found: Record<string, unknown>[] = []) => {
  if (Array.isArray(node)) {
    for (const item of node) collectObjects(item, found);
  } else if (node !== null && typeof node === "object") {
    const record = asRecord(node);
    if (record.type === "object") found.push(record);
    for (const value of Object.values(record)) collectObjects(value, found);
  }
  return found;
};

describe("generateJsonSchemaDocuments (R6.1)", () => {
  it("returns exactly the recipe document and the ops document", () => {
    const docs = generateJsonSchemaDocuments();
    expect(Object.keys(docs).sort()).toEqual(["ops", "recipe"]);
  });

  it("names the JSON Schema draft 2020-12 in $schema on both documents", () => {
    const docs = generateJsonSchemaDocuments();
    expect(asRecord(docs.recipe).$schema).toBe(DRAFT);
    expect(asRecord(docs.ops).$schema).toBe(DRAFT);
  });

  it("makes the recipe an object document and the ops an array document limited to opsPerEditMax", () => {
    const docs = generateJsonSchemaDocuments();
    expect(asRecord(docs.recipe).type).toBe("object");
    expect(asRecord(docs.ops).type).toBe("array");
    expect(asRecord(docs.ops).maxItems).toBe(SCHEMA_LIMITS.opsPerEditMax);
  });

  it("is deterministic: two generations serialize to identical bytes (R6.4)", () => {
    const first = serializeJsonSchemaDocuments(generateJsonSchemaDocuments());
    const second = serializeJsonSchemaDocuments(generateJsonSchemaDocuments());
    expect(second).toBe(first);
  });

  it("disallows extra properties on every object in both documents", () => {
    const docs = generateJsonSchemaDocuments();
    for (const [name, doc] of Object.entries(docs)) {
      const objects = collectObjects(doc);
      expect(objects.length, `${name} has object nodes`).toBeGreaterThan(0);
      for (const node of objects) {
        expect(node.additionalProperties, `${name}: object node`).toBe(false);
      }
    }
  });

  it("uses the schemas it is given instead of the default ones", () => {
    const docs = generateJsonSchemaDocuments({
      recipe: z.strictObject({ a: z.string() }),
      ops: z.array(z.number()),
    });
    expect(asRecord(docs.recipe).$schema).toBe(DRAFT);
    expect(asRecord(asRecord(docs.recipe).properties).a).toEqual({ type: "string" });
    expect(asRecord(docs.ops).type).toBe("array");
  });
});

describe("serializeJsonSchemaDocuments (R6.4)", () => {
  const unsorted = {
    recipe: { z: 1, a: { y: [3, 1, 2], b: 2 } },
    ops: { m: [{ d: 1, c: 2 }], $schema: DRAFT },
  };

  it("sorts object keys at every depth and keeps array order", () => {
    const text = serializeJsonSchemaDocuments(unsorted as never);
    const expected = `${JSON.stringify(
      {
        ops: { $schema: DRAFT, m: [{ c: 2, d: 1 }] },
        recipe: { a: { b: 2, y: [3, 1, 2] }, z: 1 },
      },
      null,
      2,
    )}\n`;
    expect(text).toBe(expected);
  });

  it("indents with 2 spaces, uses LF only, and ends with exactly one newline", () => {
    const text = serializeJsonSchemaDocuments(unsorted as never);
    expect(text).not.toContain("\r");
    expect(text).not.toContain("\t");
    expect(text.endsWith("}\n")).toBe(true);
    expect(text.endsWith("\n\n")).toBe(false);
    expect(text.split("\n")[1]?.startsWith('  "')).toBe(true);
  });

  it("gives the same text whatever the key order of the input", () => {
    const reordered = {
      ops: { $schema: DRAFT, m: [{ c: 2, d: 1 }] },
      recipe: { a: { b: 2, y: [3, 1, 2] }, z: 1 },
    };
    expect(serializeJsonSchemaDocuments(reordered as never)).toBe(
      serializeJsonSchemaDocuments(unsorted as never),
    );
  });

  it("round-trips: parsing the text gives back an equal document", () => {
    const docs = generateJsonSchemaDocuments();
    expect(JSON.parse(serializeJsonSchemaDocuments(docs))).toEqual(docs);
  });
});

describe("writeJsonSchemaFile (R6.3, R6.5)", () => {
  it("writes the serialized documents to the path", () => {
    const path = join(dir, "written.json");
    writeJsonSchemaFile(path);
    expect(readFileSync(path, "utf8")).toBe(
      serializeJsonSchemaDocuments(generateJsonSchemaDocuments()),
    );
  });

  it("writes the same bytes on a second run", () => {
    const path = join(dir, "twice.json");
    writeJsonSchemaFile(path);
    const first = readFileSync(path);
    writeJsonSchemaFile(path);
    expect(readFileSync(path).equals(first)).toBe(true);
  });

  it("fails on an unrepresentable recipe construct, names the root, and creates no file", () => {
    const path = join(dir, "never-created.json");
    expect(() => writeJsonSchemaFile(path, { recipe: z.date(), ops: OpListSchema })).toThrow(
      /^JSON Schema export failed for "recipe" at #: .+/,
    );
    expect(existsSync(path)).toBe(false);
  });

  it("fails on an unrepresentable op list construct and names the ops document", () => {
    const path = join(dir, "never-created-ops.json");
    expect(() =>
      writeJsonSchemaFile(path, { recipe: z.strictObject({ a: z.string() }), ops: z.bigint() }),
    ).toThrow(/^JSON Schema export failed for "ops" at #: .+/);
    expect(existsSync(path)).toBe(false);
  });

  it("names the path of a nested construct, joined by slashes", () => {
    const path = join(dir, "nested.json");
    const nested = z.strictObject({ outer: z.strictObject({ inner: z.date() }) });
    let message = "";
    try {
      writeJsonSchemaFile(path, { recipe: nested, ops: OpListSchema });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toMatch(
      /^JSON Schema export failed for "recipe" at #\/[^:]*outer[^:]*inner[^:]*: .+/,
    );
    expect(existsSync(path)).toBe(false);
  });

  it("leaves an existing file byte for byte unchanged when generation fails", () => {
    const path = join(dir, "kept.json");
    mkdirSync(dir, { recursive: true });
    const before = '{"keep":"me"}\n';
    writeFileSync(path, before);
    expect(() => writeJsonSchemaFile(path, { recipe: z.date(), ops: OpListSchema })).toThrow(
      /JSON Schema export failed/,
    );
    expect(readFileSync(path, "utf8")).toBe(before);
  });
});

describe("checkGeneratedFile (R6.3)", () => {
  const expectedText = () => serializeJsonSchemaDocuments(generateJsonSchemaDocuments());

  it("passes when the file holds exactly the expected text", () => {
    const path = join(dir, "same.json");
    writeFileSync(path, expectedText());
    expect(() => checkGeneratedFile(path, expectedText())).not.toThrow();
  });

  it("throws an error naming the path when the file is missing", () => {
    const path = join(dir, "missing.json");
    expect(() => checkGeneratedFile(path, expectedText())).toThrow(Error);
    expect(() => checkGeneratedFile(path, expectedText())).toThrow(path);
  });

  it("throws an error naming the path when the file differs", () => {
    const path = join(dir, "different.json");
    writeFileSync(path, `${expectedText()} `);
    expect(() => checkGeneratedFile(path, expectedText())).toThrow(path);
  });

  it("throws when only the trailing newline differs", () => {
    const path = join(dir, "no-newline.json");
    writeFileSync(path, expectedText().trimEnd());
    expect(() => checkGeneratedFile(path, expectedText())).toThrow(path);
  });
});

describe("the committed generated file (R6.3)", () => {
  it("equals the in-memory generation byte for byte", () => {
    const expected = serializeJsonSchemaDocuments(generateJsonSchemaDocuments());
    expect(() => checkGeneratedFile(GENERATED_PATH, expected)).not.toThrow();
  });

  it("holds the recipe and the ops documents with the draft named", () => {
    const parsed = JSON.parse(readFileSync(GENERATED_PATH, "utf8")) as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(["ops", "recipe"]);
    expect(asRecord(parsed.recipe).$schema).toBe(DRAFT);
    expect(asRecord(parsed.ops).$schema).toBe(DRAFT);
  });
});
