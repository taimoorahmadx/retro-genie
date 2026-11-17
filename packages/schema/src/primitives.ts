// Zod primitives for recipe values. Each failure carries its error code in issues[0].message,
// so the validator can turn a Zod issue into an EditError without a second lookup.
// Spec: game-schema-and-template-system, task 2.4. Requirements 3.4, 3.5, 3.7, 3.9.
import { isRenderableText } from "@retrogenie/console";
import { z } from "zod";
import { LIMIT_CODES, type LimitName, SCHEMA_LIMITS } from "./limits";

const ID_PATTERN = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
const TEMPLATE_ID_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

// Pattern first, then length. A pattern failure is always the shape code, so `bad_id` never
// hides a length problem behind it or the other way round.
function idLike(pattern: RegExp, shapeCode: "bad_id" | "bad_template_id", overlong: string) {
  return z.string().superRefine((value, ctx) => {
    const code = !pattern.test(value)
      ? shapeCode
      : value.length > SCHEMA_LIMITS.idLengthMax
        ? overlong
        : undefined;
    if (code !== undefined) {
      ctx.addIssue({ code: "custom", message: code, input: value });
    }
  });
}

export function id() {
  return idLike(ID_PATTERN, "bad_id", LIMIT_CODES.idLengthMax);
}

// Over the length, a template id reports `bad_template_id`, not a limit code. Its own rule
// owns that failure, as the design's primitive table says.
export function templateId() {
  return idLike(TEMPLATE_ID_PATTERN, "bad_template_id", "bad_template_id");
}

// `limitName` makes an over-length text report that limit's code. Without it, `bad_text`.
export function text(max: number, limitName?: LimitName) {
  return z.string().superRefine((value, ctx) => {
    const overlong = limitName === undefined ? "bad_text" : LIMIT_CODES[limitName];
    const code =
      value.length === 0 || !isRenderableText(value)
        ? "bad_text"
        : value.length > max
          ? overlong
          : undefined;
    if (code !== undefined) {
      ctx.addIssue({ code: "custom", message: code, input: value });
    }
  });
}

// The base check is a number type check, so strings and booleans fail as bad_number rather than
// Zod's own invalid_type. Infinity and NaN fail as bad_number too. A plain z.number has a JSON
// Schema form, which z.custom does not, so the JSON Schema export (R6) can cover integers.
export function intIn(min: number, max: number, limitName?: LimitName) {
  return z.number({ error: "bad_number" }).superRefine((value, ctx) => {
    const outside = limitName === undefined ? "out_of_range" : LIMIT_CODES[limitName];
    const code =
      !Number.isInteger(value) || Object.is(value, -0)
        ? "bad_number"
        : value < min || value > max
          ? outside
          : undefined;
    if (code !== undefined) {
      ctx.addIssue({ code: "custom", message: code, input: value });
    }
  });
}
