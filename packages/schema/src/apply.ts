// applyOps (design "One edit path" and "Edit operations", R5.11 to R5.21). It parses the op list,
// copies the recipe, applies a start op first, applies the other ops in order to the working copy,
// and validates the final copy only. The input recipe, ops, and catalog are never changed: every
// value that goes into the working copy is copied first.
// Spec: game-schema-and-template-system, task 4.2. Requirements 5.11 to 5.21.
import type { Result } from "@retrogenie/console";
import { type EditError, type ErrorCode, editError, err, ok, type PathSegment } from "./errors";
import { type EditOp, parseOps } from "./ops";
import type { Recipe } from "./recipe";
import { type EditContext, type ValidRecipe, validateRecipe } from "./validate";

export type ApplyResult = Result<ValidRecipe, readonly EditError[]>;

export function applyOps(recipe: Recipe, ops: unknown, ctx: EditContext): ApplyResult {
  try {
    const parsed = parseOps(ops);
    if (!parsed.ok) return err(parsed.error);
    const list = parsed.value;

    // A start op replaces the working copy, so ops before it would be lost. The parser already
    // rejects a start op that is not first, so only index 0 can start a copy.
    const first = list[0];
    let work: unknown;
    let firstEdit = 0;
    if (first?.type === "switch_template") {
      const seed = ctx.catalog.find((entry) => entry.id === first.templateId);
      if (seed === undefined) return err([editError("op_unknown_template", [], 0)]);
      work = structuredClone(seed.recipe);
      firstEdit = 1;
    } else if (first?.type === "compose") {
      work = copyValue(first.recipe);
      firstEdit = 1;
    } else {
      work = structuredClone(recipe);
    }

    for (const [i, op] of list.entries()) {
      if (i < firstEdit) continue;
      const error = applyOne(work, op, i);
      if (error !== undefined) return err([error]);
    }

    const checked = validateRecipe(work, ctx);
    return checked.ok ? ok(checked.value) : err(checked.error);
  } catch {
    return err([editError("not_json", [])]);
  }
}

// ----- one op -----

// The working copy is plain data after the copies above, so an entry is an object with an `id`,
// or a string for the one collection of ids (startingItems).
function applyOne(root: unknown, op: EditOp, at: number): EditError | undefined {
  switch (op.type) {
    case "set": {
      const target = locate(root, op.path);
      if (!target.ok) return failAt(target, at);
      const parent = locate(root, op.path.slice(0, -1));
      if (!parent.ok) return failAt(parent, at);
      const key = op.path[op.path.length - 1];
      if (key === undefined || typeof parent.value !== "object" || parent.value === null) {
        return editError("op_bad_path", op.path, at);
      }
      (parent.value as Record<PathSegment, unknown>)[key] = copyValue(op.value);
      return undefined;
    }
    case "add": {
      const list = locate(root, op.path);
      if (!list.ok) return failAt(list, at);
      if (!Array.isArray(list.value)) return editError("op_bad_path", op.path, at);
      const entries: unknown[] = list.value;
      const entry = copyValue(op.entry);
      if (entries.some((existing) => sameEntry(existing, entry))) {
        return editError("op_duplicate_entry", op.path, at);
      }
      entries.push(entry);
      return undefined;
    }
    case "remove": {
      const list = locate(root, op.path);
      if (!list.ok) return failAt(list, at);
      if (!Array.isArray(list.value)) return editError("op_bad_path", op.path, at);
      const entries: unknown[] = list.value;
      const index = entries.findIndex((existing) => entryId(existing) === op.id);
      if (index < 0) return editError("op_unknown_entry", op.path, at);
      entries.splice(index, 1);
      return undefined;
    }
    default:
      // Start ops only appear at index 0, and applyOps has already applied that one.
      return undefined;
  }
}

// ----- walking the working copy -----

type Located =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly code: ErrorCode; readonly path: readonly PathSegment[] };

// Follows a path through the working copy. An id selects an entry of an array, a number selects
// by position, and a string selects a key of an object. The error path stops before the failing
// segment, so an unknown id never reaches the error.
function locate(root: unknown, path: readonly PathSegment[]): Located {
  let node: unknown = root;
  const kept: PathSegment[] = [];
  for (const seg of path) {
    if (Array.isArray(node)) {
      if (typeof seg === "number") {
        if (seg >= node.length) return { ok: false, code: "op_bad_index", path: kept };
        node = node[seg];
      } else {
        const index = node.findIndex((entry) => entryId(entry) === seg);
        if (index < 0) return { ok: false, code: "op_unknown_entry", path: kept };
        node = node[index];
      }
    } else if (typeof node === "object" && node !== null && typeof seg === "string") {
      if (!Object.hasOwn(node, seg)) return { ok: false, code: "op_bad_path", path: kept };
      node = (node as Record<string, unknown>)[seg];
    } else {
      return { ok: false, code: "op_bad_path", path: kept };
    }
    kept.push(seg);
  }
  return { ok: true, value: node };
}

function failAt(failed: Extract<Located, { ok: false }>, at: number): EditError {
  return editError(failed.code, failed.path, at);
}

function entryId(entry: unknown): unknown {
  if (typeof entry === "string") return entry;
  if (typeof entry === "object" && entry !== null && Object.hasOwn(entry, "id")) {
    return (entry as { id: unknown }).id;
  }
  return undefined;
}

function sameEntry(existing: unknown, entry: unknown): boolean {
  const id = entryId(entry);
  return id !== undefined && entryId(existing) === id;
}

// ----- copies -----

// Copies untrusted data (op values, the compose recipe) without throwing on anything that is not
// JSON. Objects are rebuilt with defineProperty, so a key such as "__proto__" stays an own key and
// the validator rejects it. Values that are not JSON pass through unchanged and the validator
// rejects them.
function copyValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(copyValue);
  if (typeof value !== "object" || value === null) return value;
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return value;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    Object.defineProperty(out, key, {
      value: copyValue((value as Record<string, unknown>)[key]),
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out;
}
