import { z } from "zod";
import { RECIPE_INPUT_SHAPE, resolveRecipeInput, toolError, toolJson } from "../recipe-input";
import type { ToolDef } from "../registry";

const ValidateCartridgeInput = z.object(RECIPE_INPUT_SHAPE);

export const validateCartridgeTool: ToolDef<typeof ValidateCartridgeInput> = {
  name: "validate_cartridge",
  description:
    "Validates a RetroGenie recipe, shareText, or templateId against schema limits and size budgets.",
  input: ValidateCartridgeInput,
  async run(args, ctx) {
    const resolved = resolveRecipeInput(args, ctx.repoRoot);
    if (resolved.kind === "tool_error") {
      return toolError(resolved.message);
    }
    if (resolved.kind === "validation_error") {
      return toolJson({
        ok: false,
        code: resolved.code,
        errors: resolved.errors,
      });
    }
    return toolJson({ ok: true });
  },
};
