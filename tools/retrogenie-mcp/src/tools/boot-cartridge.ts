import { MAX_SCRIPT_FRAMES } from "@retrogenie/devkit";
import { z } from "zod";
import {
  RECIPE_INPUT_SHAPE,
  resolveRecipeInput,
  runRecipeSimulation,
  toolError,
  toolJson,
} from "../recipe-input";
import type { ToolDef } from "../registry";

const BootCartridgeInput = z.object({
  ...RECIPE_INPUT_SHAPE,
  frames: z.number().int().min(1).max(MAX_SCRIPT_FRAMES).default(600),
  seed: z.number().int().min(0).max(0xffffffff).default(1),
  script: z.string().optional(),
});

function formatOutcome(outcome: 0 | 1 | 2): "playing" | "win" | "lose" {
  if (outcome === 1) return "win";
  if (outcome === 2) return "lose";
  return "playing";
}

export const bootCartridgeTool: ToolDef<typeof BootCartridgeInput> = {
  name: "boot_cartridge",
  description:
    "Boots a validated recipe, shareText, or templateId headlessly for N frames and returns its finalHash and outcome.",
  input: BootCartridgeInput,
  async run(args, ctx) {
    const resolved = resolveRecipeInput(args, ctx.repoRoot);
    if (resolved.kind === "tool_error") {
      return toolError(resolved.message);
    }
    if (resolved.kind === "validation_error") {
      const summary = resolved.errors
        .map((e) => (e.path ? `${e.path}: ${e.message}` : e.message))
        .join("; ");
      return toolError(`Invalid cartridge (${resolved.code}): ${summary}`);
    }

    const sim = runRecipeSimulation(resolved.recipe, args.frames, args.seed, args.script);
    if (!sim.ok) {
      return toolError(sim.message);
    }

    return toolJson({
      frames: args.frames,
      finalHash: sim.finalHash,
      outcome: formatOutcome(sim.result.final.outcome),
    });
  },
};
