import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { z } from "zod";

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

// Wire body of POST /api/genie: a reply envelope (ops or refusal) or an error body (design C8).
export const GenieHttpResponse = z.union([
  GenieResponse,
  z.strictObject({
    error: z.strictObject({ code: z.enum(GENIE_HTTP_ERROR_CODES) }),
  }),
]);
