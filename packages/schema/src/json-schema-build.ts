// Builds the recipe and op list JSON Schema documents from the Zod schemas, serializes them to the
// committed file's text, and checks that file. Generation is all-or-nothing: a construct Zod cannot
// represent throws before any file is written (R6.5). Spec: game-schema-and-template-system, task 4.7.
// Requirements 6.1, 6.3, 6.4, 6.5.
import { readFileSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { OpListSchema } from "./ops";
import { RecipeSchema } from "./recipe";

export interface JsonSchemaSources {
  readonly recipe: z.ZodType;
  readonly ops: z.ZodType;
}

export type JsonSchemaDocument = Readonly<Record<string, unknown>>;

export interface JsonSchemaDocuments {
  readonly recipe: JsonSchemaDocument;
  readonly ops: JsonSchemaDocument;
}

const DEFAULT_SOURCES: JsonSchemaSources = { recipe: RecipeSchema, ops: OpListSchema };

// JSON Pointer (RFC 6901) of a schema path: "#" for the root, "#/levels/0" otherwise. Keys escape
// "~" and "/" so one path string names exactly one schema.
function pointerOf(path: readonly (string | number)[]): string {
  const segments = path.map(
    (segment) => `/${String(segment).replaceAll("~", "~0").replaceAll("/", "~1")}`,
  );
  return `#${segments.join("")}`;
}

function toDocument(name: "recipe" | "ops", schema: z.ZodType): JsonSchemaDocument {
  return z.toJSONSchema(schema, {
    io: "input",
    target: "draft-2020-12",
    unrepresentable: ({ path, message }) => {
      throw new Error(`JSON Schema export failed for "${name}" at ${pointerOf(path)}: ${message}`);
    },
  }) as JsonSchemaDocument;
}

export function generateJsonSchemaDocuments(
  sources: JsonSchemaSources = DEFAULT_SOURCES,
): JsonSchemaDocuments {
  return {
    recipe: toDocument("recipe", sources.recipe),
    ops: toDocument("ops", sources.ops),
  };
}

// Sorts object keys at every depth. Array order is kept, because it carries meaning.
function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeysDeep);
  if (value !== null && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      sorted[key] = sortKeysDeep(source[key]);
    }
    return sorted;
  }
  return value;
}

// Two-space indent, LF line endings, exactly one trailing newline, sorted keys (R6.4).
export function serializeJsonSchemaDocuments(documents: JsonSchemaDocuments): string {
  return `${JSON.stringify(sortKeysDeep(documents), null, 2)}\n`;
}

// Generates both documents first. The file is written only when both succeed.
export function writeJsonSchemaFile(path: string, sources?: JsonSchemaSources): void {
  const text = serializeJsonSchemaDocuments(generateJsonSchemaDocuments(sources));
  writeFileSync(path, text);
}

export function checkGeneratedFile(path: string, expectedText: string): void {
  let actual: string;
  try {
    actual = readFileSync(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new Error(
        `Generated JSON Schema file is missing: ${path}. Run "pnpm --filter @retrogenie/schema build:json-schema".`,
      );
    }
    throw error;
  }
  if (actual !== expectedText) {
    throw new Error(
      `Generated JSON Schema file is out of date: ${path}. Run "pnpm --filter @retrogenie/schema build:json-schema".`,
    );
  }
}
