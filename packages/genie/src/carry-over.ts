import type { EditOp, Recipe } from "@retrogenie/schema";
import type { ComposeOp } from "./compact-compose";
// Spec: ai-edit-pipeline, task 1.4. Requirements 3.8, 3.9 (design C5).
// A start op replaces the whole working recipe, so the title and label style would be lost. After
// switch_template, two `set` ops put them back right after the start op. A `set` after compose
// would fail with op_bad_path, because the compose recipe may leave those paths out. So after
// compose, the current values go into the compose recipe itself. Later ops of the same path win by
// order. applyOps still validates the final recipe.

export const CARRIED_OPS = 2;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Returns a copy of the compose op with the current title and label style filled in where the
// composed recipe has none. The input op is never mutated.
const fillCompose = (op: ComposeOp, current: Recipe): ComposeOp => {
  const recipe: Record<string, unknown> = { ...op.recipe };
  if (!Object.hasOwn(recipe, "title")) {
    recipe.title = current.title;
  }
  const skin = isObject(recipe.skin) ? recipe.skin : {};
  if (!Object.hasOwn(skin, "labelStyle")) {
    recipe.skin = { ...skin, labelStyle: current.skin.labelStyle };
  }
  return { ...op, recipe } as ComposeOp;
};

export function carryOver(
  current: Recipe,
  ops: readonly EditOp[],
  composed: ComposeOp | null,
): EditOp[] {
  const start = ops[0];
  if (start === undefined) {
    return [];
  }
  if (start.type === "compose") {
    const source = composed ?? start;
    return [fillCompose(source, current), ...ops.slice(1)];
  }
  if (start.type !== "switch_template") {
    return [...ops];
  }
  const inserted: EditOp[] = [
    { type: "set", path: ["title"], value: current.title },
    { type: "set", path: ["skin", "labelStyle"], value: current.skin.labelStyle },
  ];
  return [start, ...inserted, ...ops.slice(1)];
}
