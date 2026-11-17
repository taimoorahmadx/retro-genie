// The JSON Schema documents for the recipe and the edit op list, exported as data. The values are
// read from the generated file, so loading this module calls no Zod export. The file is written by
// `pnpm --filter @retrogenie/schema build:json-schema`. Spec: game-schema-and-template-system,
// task 4.7. Requirements 6.2.
import generated from "./generated/json-schema.json";

export const recipeJsonSchema: Readonly<Record<string, unknown>> = generated.recipe;
export const opListJsonSchema: Readonly<Record<string, unknown>> = generated.ops;
