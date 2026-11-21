import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { z } from "zod";
import { isTag, type Tag } from "./tags";

// Spec: arcade-shelf, task 2.2. Requirements 7.1, 7.3, 9.1 (design C2 index, C5 catalog, D-99).
// The index is a sidecar file, not part of the recipes, so the genie can pick a pattern by its
// Tags without loading every recipe. PATTERN_BYTES_MAX is a prompt budget, not a recipe limit.
// 4,000 bytes (D-99 amendment): the power-candy-chase maze needed more room than 3,000.
export const PATTERN_BYTES_MAX = 4_000;

export interface PatternEntry {
  readonly id: string;
  readonly tags: readonly Tag[];
}

export interface PatternCatalog {
  readonly defaultId: string;
  readonly entries: readonly PatternEntry[];
}

// Same shape as the schema's template ids: lowercase words joined by single hyphens, digits allowed.
const PATTERN_ID_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const TAGS_PER_PATTERN_MAX = 8;

const patternIdSchema = z
  .string()
  .regex(PATTERN_ID_PATTERN)
  .refine((id) => id.length <= SCHEMA_LIMITS.idLengthMax);

const tagSchema = z.custom<Tag>((value) => typeof value === "string" && isTag(value));

const entrySchema = z.strictObject({
  id: patternIdSchema,
  tags: z.array(tagSchema).min(1).max(TAGS_PER_PATTERN_MAX),
});

const indexSchema = z
  .strictObject({
    version: z.literal(1),
    defaultId: z.string(),
    patterns: z.array(entrySchema).min(1),
  })
  .superRefine((index, ctx) => {
    const ids = new Set<string>();
    for (const [position, entry] of index.patterns.entries()) {
      if (ids.has(entry.id)) {
        ctx.addIssue({
          code: "custom",
          message: `duplicate pattern id ${entry.id}`,
          path: ["patterns", position, "id"],
        });
      }
      ids.add(entry.id);
      if (new Set<string>(entry.tags).size !== entry.tags.length) {
        ctx.addIssue({
          code: "custom",
          message: `duplicate tag in pattern ${entry.id}`,
          path: ["patterns", position, "tags"],
        });
      }
    }
    if (!ids.has(index.defaultId)) {
      ctx.addIssue({
        code: "custom",
        message: "defaultId is not a pattern id",
        path: ["defaultId"],
      });
    }
  });

// Throws a ZodError on any rule break. Returns fresh arrays, so the caller's raw input is not kept.
export function createPatternCatalog(raw: unknown): PatternCatalog {
  const index = indexSchema.parse(raw);
  return {
    defaultId: index.defaultId,
    entries: index.patterns.map((entry) => ({ id: entry.id, tags: [...entry.tags] })),
  };
}
