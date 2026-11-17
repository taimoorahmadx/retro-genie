// Edit op parser (design "Edit operations", R5.1 to R5.10). It checks the op list and each op
// against the recipe schema and returns typed ops. It never reads a recipe and never applies an op:
// existence checks and the final validation belong to applyOps. Pure and total: every input gives
// an ok or an error result, and the input is never modified.
// Spec: game-schema-and-template-system, task 4.1. Requirements 5.1 to 5.10.
import { LIMITS, type Result } from "@retrogenie/console";
import { z } from "zod";
import { type EditError, type ErrorCode, editError, err, ok, type PathSegment } from "./errors";
import { LIMIT_CODES, SCHEMA_LIMITS } from "./limits";
import { id, templateId } from "./primitives";
import { RecipeSchema } from "./recipe";

export type EditOp =
  | { readonly type: "set"; readonly path: readonly PathSegment[]; readonly value: unknown }
  | { readonly type: "add"; readonly path: readonly PathSegment[]; readonly entry: unknown }
  | { readonly type: "remove"; readonly path: readonly PathSegment[]; readonly id: string }
  | { readonly type: "switch_template"; readonly templateId: string }
  | { readonly type: "compose"; readonly recipe: Readonly<Record<string, unknown>> };

// Keys each op type carries besides `type`. Any other key is unknown_key (R5.7).
const OP_KEYS: Readonly<Record<EditOp["type"], readonly string[]>> = Object.freeze({
  set: ["path", "value"],
  add: ["path", "entry"],
  remove: ["path", "id"],
  switch_template: ["templateId"],
  compose: ["recipe"],
});

// Addable collections, as walked paths: "*" stands for an id segment. Entries of these collections
// have ids, so `add` and `remove` name them that way.
const ADDABLE: ReadonlySet<string> = new Set([
  "entityDefs",
  "rules",
  "counters",
  "assets",
  "artSlots",
  "audioSlots",
  "startingItems",
  "levels/*/placements",
  "levels/*/areas",
  "levels/*/spawners",
]);

// Largest index an index segment may name, per array field. Arrays without a design limit get
// the default: the parser only keeps absurd indices out, and the validator checks the real size.
const INDEX_MAX: Readonly<Record<string, number>> = Object.freeze({
  behaviors: SCHEMA_LIMITS.behaviorsPerEntityMax,
  actions: SCHEMA_LIMITS.actionsPerRuleMax,
  rows: SCHEMA_LIMITS.levelHeightMax,
  frames: SCHEMA_LIMITS.artFramesMax,
  winGoals: SCHEMA_LIMITS.goalsMax,
  loseGoals: SCHEMA_LIMITS.goalsMax,
  startingItems: SCHEMA_LIMITS.inventorySlots,
  wave: LIMITS.waveSamples,
  steps: LIMITS.sfxStepsMax,
});
const INDEX_MAX_DEFAULT = 256;

const ID_SCHEMA = id();
const TEMPLATE_ID_SCHEMA = templateId();

const hasOwn = (target: object, key: string): boolean => Object.hasOwn(target, key);

// A plain object is one whose prototype is Object.prototype or null. Maps, Dates, and class
// instances fail, so a compose value is always JSON-shaped data.
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === null || Object.getPrototypeOf(proto) === null;
}

// ----- walking a path through the schema -----

// What a path step leads to. `schema` is the value schema at that point, used to check `set`
// values and the entry of `add`. An object node carries its shape so the next segment can be
// looked up by name.
type Node =
  | {
      readonly kind: "object";
      readonly schema: z.ZodType;
      readonly shape: Readonly<Record<string, z.ZodType>>;
    }
  | { readonly kind: "idArray"; readonly schema: z.ZodType; readonly element: z.ZodObject }
  | {
      readonly kind: "indexArray";
      readonly schema: z.ZodType;
      readonly element: z.ZodType;
      readonly max: number;
    }
  | { readonly kind: "leaf"; readonly schema: z.ZodType };

const ROOT: Node = { kind: "object", schema: RecipeSchema, shape: RecipeSchema.shape };

function indexMax(field: string | undefined): number {
  if (field === undefined || !hasOwn(INDEX_MAX, field)) return INDEX_MAX_DEFAULT;
  return INDEX_MAX[field] ?? INDEX_MAX_DEFAULT;
}

function nodeFor(schema: z.ZodType, field: string | undefined): Node {
  const inner = schema instanceof z.ZodNullable ? schema.unwrap() : schema;
  if (inner instanceof z.ZodObject) return { kind: "object", schema, shape: inner.shape };
  if (inner instanceof z.ZodArray) {
    // Zod types an array's element as the core base class; the classic ZodType is what the walker uses.
    const element = inner.element as z.ZodType;
    // An array whose entries carry an `id` is addressed by id. Any other array is addressed by index.
    if (element instanceof z.ZodObject && hasOwn(element.shape, "id")) {
      return { kind: "idArray", schema, element };
    }
    return { kind: "indexArray", schema, element, max: indexMax(field) };
  }
  return { kind: "leaf", schema };
}

interface Failure {
  readonly ok: false;
  readonly code: ErrorCode;
  // Only the segments that passed their check, so no input text reaches the error.
  readonly path: readonly PathSegment[];
}

interface Walked {
  readonly ok: true;
  readonly node: Node;
  readonly pattern: string;
  readonly path: readonly PathSegment[];
  // The path ends at an entry selected by id, which would change that entry's id.
  readonly atEntry: boolean;
  readonly sawIdField: boolean;
}

const fail = (code: ErrorCode, path: readonly PathSegment[]): Failure => ({
  ok: false,
  code,
  path,
});

function walk(path: unknown): Walked | Failure {
  if (!Array.isArray(path)) return fail("op_bad_path", []);
  const segments: readonly unknown[] = path;
  if (segments.length === 0) return fail("op_bad_path", []);

  const kept: PathSegment[] = [];
  const names: string[] = [];
  let node: Node = ROOT;
  let atEntry = false;
  let sawIdField = false;

  for (let i = 0; i < segments.length; i++) {
    const seg: unknown = segments[i];
    if (node.kind === "object") {
      if (typeof seg !== "string" || !hasOwn(node.shape, seg)) return fail("op_bad_path", kept);
      if (seg === "id") sawIdField = true;
      kept.push(seg);
      names.push(seg);
      node = nodeFor(node.shape[seg] as z.ZodType, seg);
      atEntry = false;
    } else if (node.kind === "idArray") {
      if (typeof seg !== "string" || !ID_SCHEMA.safeParse(seg).success) {
        return fail("op_bad_path", kept);
      }
      kept.push(seg);
      names.push("*");
      node = { kind: "object", schema: node.element, shape: node.element.shape };
      atEntry = true;
    } else if (node.kind === "indexArray") {
      if (typeof seg !== "number") return fail("op_bad_path", kept);
      if (!Number.isInteger(seg) || seg < 0 || seg >= node.max) return fail("op_bad_index", kept);
      kept.push(seg);
      names.push("#");
      node = nodeFor(node.element, undefined);
      atEntry = false;
    } else {
      return fail("op_bad_path", kept);
    }
  }

  return { ok: true, node, pattern: names.join("/"), path: kept, atEntry, sawIdField };
}

// ----- parsing one op -----

type OpResult = { readonly ok: true; readonly op: EditOp } | Failure;

function parseSet(obj: Record<string, unknown>): OpResult {
  const walked = walk(obj.path);
  if (!walked.ok) return walked;
  if (walked.path[0] === "schemaVersion" || walked.sawIdField || walked.atEntry) {
    return fail("op_not_settable", walked.path);
  }
  if (!walked.node.schema.safeParse(obj.value).success) return fail("op_bad_value", walked.path);
  return { ok: true, op: { type: "set", path: walked.path, value: obj.value } };
}

// The entry schema of an addable collection, or undefined when the node is not a collection.
function entrySchemaOf(node: Node): z.ZodType | undefined {
  if (node.kind === "idArray" || node.kind === "indexArray") return node.element;
  return undefined;
}

function parseAdd(obj: Record<string, unknown>): OpResult {
  const walked = walk(obj.path);
  if (!walked.ok) return walked;
  const entrySchema = entrySchemaOf(walked.node);
  if (!ADDABLE.has(walked.pattern) || entrySchema === undefined) {
    return fail("op_not_addable", walked.path);
  }
  if (!entrySchema.safeParse(obj.entry).success) return fail("op_bad_value", walked.path);
  return { ok: true, op: { type: "add", path: walked.path, entry: obj.entry } };
}

function parseRemove(obj: Record<string, unknown>): OpResult {
  const walked = walk(obj.path);
  if (!walked.ok) return walked;
  if (!ADDABLE.has(walked.pattern)) return fail("op_not_addable", walked.path);
  const entryId = ID_SCHEMA.safeParse(obj.id);
  if (!entryId.success) return fail("op_bad_value", walked.path);
  return { ok: true, op: { type: "remove", path: walked.path, id: entryId.data } };
}

function parseSwitchTemplate(obj: Record<string, unknown>): OpResult {
  const parsed = TEMPLATE_ID_SCHEMA.safeParse(obj.templateId);
  if (!parsed.success) return fail("op_bad_value", []);
  return { ok: true, op: { type: "switch_template", templateId: parsed.data } };
}

function parseCompose(obj: Record<string, unknown>): OpResult {
  if (!isPlainObject(obj.recipe)) return fail("op_bad_value", []);
  return { ok: true, op: { type: "compose", recipe: obj.recipe } };
}

function parseOp(raw: unknown): OpResult {
  if (!isPlainObject(raw)) return fail("wrong_type", []);
  const obj = raw;
  if (!hasOwn(obj, "type")) return fail("op_bad_type", []);
  const type = obj.type;
  if (typeof type !== "string" || !hasOwn(OP_KEYS, type)) return fail("op_bad_type", []);
  const allowed = OP_KEYS[type as EditOp["type"]];

  for (const key of Object.keys(obj)) {
    if (key !== "type" && !allowed.includes(key)) return fail("unknown_key", []);
  }
  for (const key of allowed) {
    if (!hasOwn(obj, key)) return fail("missing_key", []);
  }

  switch (type) {
    case "set":
      return parseSet(obj);
    case "add":
      return parseAdd(obj);
    case "remove":
      return parseRemove(obj);
    case "switch_template":
      return parseSwitchTemplate(obj);
    default:
      return parseCompose(obj);
  }
}

// A throwing getter or Proxy trap inside one op must not escape the parser (R5.6).
function parseOpSafely(raw: unknown): OpResult {
  try {
    return parseOp(raw);
  } catch {
    return fail("not_json", []);
  }
}

// ----- the op list -----

// Parses an op list. The length check runs before any op is read, so an oversized list of hostile
// ops is rejected without touching its elements (R5.7).
export function parseOps(value: unknown): Result<readonly EditOp[], readonly EditError[]> {
  try {
    if (!Array.isArray(value)) return err([editError("ops_not_array", [])]);
    const list: readonly unknown[] = value;
    if (list.length > SCHEMA_LIMITS.opsPerEditMax) {
      return err([editError(LIMIT_CODES.opsPerEditMax, [])]);
    }

    const ops: EditOp[] = [];
    const errors: EditError[] = [];
    let startSeen = false;

    for (let i = 0; i < list.length; i++) {
      const result = parseOpSafely(list[i]);
      if (!result.ok) {
        errors.push(editError(result.code, result.path, i));
        continue;
      }
      const { op } = result;
      if (op.type === "switch_template" || op.type === "compose") {
        // A second start op is reported as repeated even when it is also out of place (R5.7).
        if (startSeen) errors.push(editError("op_start_repeated", [], i));
        else if (i !== 0) errors.push(editError("op_start_not_first", [], i));
        startSeen = true;
      }
      ops.push(op);
    }

    if (errors.length > 0) return err(errors);
    return ok(ops);
  } catch {
    return err([editError("not_json", [])]);
  }
}

// ----- the op list schema, for the JSON Schema export only (R6.1) -----

// This Zod schema feeds only the JSON Schema export. It never parses: parseOps checks each op by
// hand, with the start-op rules and the path tables, and its error codes depend on that.
const PathSegmentSchema = z.union([z.string().min(1), z.number().int().nonnegative()]);

const SetOpSchema = z.strictObject({
  type: z.literal("set"),
  path: z.array(PathSegmentSchema),
  value: z.unknown(),
});

const AddOpSchema = z.strictObject({
  type: z.literal("add"),
  path: z.array(PathSegmentSchema),
  entry: z.unknown(),
});

const RemoveOpSchema = z.strictObject({
  type: z.literal("remove"),
  path: z.array(PathSegmentSchema),
  id: id(),
});

const SwitchTemplateOpSchema = z.strictObject({
  type: z.literal("switch_template"),
  templateId: templateId(),
});

const ComposeOpSchema = z.strictObject({
  type: z.literal("compose"),
  recipe: RecipeSchema,
});

const EditOpSchema = z.discriminatedUnion("type", [
  SetOpSchema,
  AddOpSchema,
  RemoveOpSchema,
  SwitchTemplateOpSchema,
  ComposeOpSchema,
]);

export const OpListSchema = z.array(EditOpSchema).max(SCHEMA_LIMITS.opsPerEditMax);
