import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { opListJsonSchema } from "@retrogenie/schema/json-schema";
import { z } from "zod";
import type { AssetLibrary } from "./asset-library";
import { compactJsonSchema } from "./compact-compose";
import { DirectorFormSchema } from "./director";
import type { GenieLevel, JsonSchema } from "./types";

// The wish is a player's short sentence. This cap is a genie input rule, not a recipe limit,
// so it lives here instead of in SCHEMA_LIMITS.
const WISH_MAX_LENGTH = 280;

const levelSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);

const refusalTextSchema = z.string().min(1).max(SCHEMA_LIMITS.textLengthMax);

// The model's reply envelope. Ops stay unknown here: parseOps inside applyOps is the one op
// validator, so the genie never keeps a second copy of the op rules.
export const GenieResponse = z.strictObject({
  level: levelSchema,
  ops: z.array(z.unknown()).max(SCHEMA_LIMITS.opsPerEditMax),
  say: z.string(),
  refusal: z.nullable(
    z.strictObject({
      reason: refusalTextSchema,
      offer: refusalTextSchema,
    }),
  ),
});

export const GenieRequest = z.strictObject({
  wish: z.string().min(1).max(WISH_MAX_LENGTH),
  recipe: z.record(z.string(), z.unknown()),
  maxLevel: levelSchema,
});

export const GENIE_HTTP_ERROR_CODES = [
  "method_not_allowed",
  "body_too_large",
  "rate_limited",
  "bad_request",
  "bad_recipe",
  "genie_timeout",
  "internal_error",
] as const;

// What the browser keeps from a game the Director made, and sends back with the next wish so an
// edit keeps the same seed (D-111). An invalid one is dropped by the route, never an error.
export const GenieMetaSchema = z.strictObject({
  form: DirectorFormSchema,
  seed: z.number().int().min(0).max(0xffffffff),
});

// Wire body of POST /api/genie: a reply envelope (ops or refusal) or an error body (design C8).
// An ops reply built by the Director pipeline also carries `genie`. The model's own reply
// (GenieResponse) never does.
export const GenieHttpResponse = z.union([
  GenieResponse.extend({ genie: GenieMetaSchema.optional() }),
  z.strictObject({
    error: z.strictObject({ code: z.enum(GENIE_HTTP_ERROR_CODES) }),
  }),
]);

// Op variants offered at each level (design C3). Level 3 swaps the full-recipe compose for the
// compact one, so the full recipe is never sent to the model (requirement 4.3).
const LEVEL_OP_TYPES: Readonly<Record<GenieLevel, readonly string[]>> = {
  1: ["set", "add", "remove", "swap_art"],
  2: ["set", "add", "remove", "switch_template", "swap_art"],
  3: ["set", "add", "remove", "switch_template", "swap_art", "compose"],
};

type Json = Record<string, unknown>;

const cache = new WeakMap<AssetLibrary, Map<GenieLevel, JsonSchema>>();

// Memoized per library and level. The schema is large, and the same level repeats on retries.
export function replyJsonSchema(maxLevel: GenieLevel, library: AssetLibrary): JsonSchema {
  let byLevel = cache.get(library);
  if (byLevel === undefined) {
    byLevel = new Map();
    cache.set(library, byLevel);
  }
  const cached = byLevel.get(maxLevel);
  if (cached !== undefined) return cached;
  const built = buildReplySchema(maxLevel, library);
  byLevel.set(maxLevel, built);
  return built;
}

// swap_art is a genie op, not a schema op: the pipeline turns it into `set` ops (retheme.ts).
function swapArtJsonSchema(library: AssetLibrary): Json {
  return {
    type: "object",
    additionalProperties: false,
    required: ["type", "slot", "sprite"],
    properties: {
      type: { const: "swap_art" },
      slot: { type: "string", minLength: 1, maxLength: SCHEMA_LIMITS.idLengthMax },
      sprite: { type: "string", enum: [...library.sprites.keys()] },
    },
  };
}

function buildReplySchema(maxLevel: GenieLevel, library: AssetLibrary): JsonSchema {
  const envelope = z.toJSONSchema(GenieResponse) as Json;
  const properties = envelope.properties as Json;
  const ops = properties.ops as Json;
  const allowed = new Set(LEVEL_OP_TYPES[maxLevel]);
  const opVariants = (opListJsonSchema.items as Json).oneOf as Json[];
  const variants: Json[] = [];
  for (const type of allowed) {
    if (type === "compose") {
      variants.push(compactJsonSchema(library));
      continue;
    }
    if (type === "swap_art") {
      variants.push(swapArtJsonSchema(library));
      continue;
    }
    const variant = opVariants.find((candidate) => {
      const typeProp = ((candidate.properties as Json).type as Json).const;
      return typeProp === type;
    });
    if (variant === undefined) throw new Error(`replyJsonSchema: no op variant ${type}`);
    variants.push(variant);
  }
  ops.items = { oneOf: variants };
  return envelope;
}
