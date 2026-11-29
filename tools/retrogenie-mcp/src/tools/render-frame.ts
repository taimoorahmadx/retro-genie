import { DEFAULT_PALETTE_ID, LIMITS, PALETTES, toRgba } from "@retrogenie/console";
import { MAX_SCRIPT_FRAMES } from "@retrogenie/devkit";
import { renderGame } from "@retrogenie/engines";
import { z } from "zod";
import { framebufferToAscii } from "../ascii";
import { encodePng } from "../png";
import {
  RECIPE_INPUT_SHAPE,
  resolveRecipeInput,
  runRecipeSimulation,
  toolError,
} from "../recipe-input";
import type { ToolDef } from "../registry";
import { scaleRgba } from "../scale";

const RenderFrameInput = z.object({
  ...RECIPE_INPUT_SHAPE,
  frame: z.number().int().min(0).max(MAX_SCRIPT_FRAMES).default(0),
  seed: z.number().int().min(0).max(0xffffffff).default(1),
  script: z.string().optional(),
  scale: z.number().int().min(1).max(8).default(2),
  asciiMode: z.enum(["half", "full"]).default("half"),
});

export const renderFrameTool: ToolDef<typeof RenderFrameInput> = {
  name: "render_frame",
  description:
    "Renders a specific frame of a recipe, shareText, or templateId as a scaled PNG image and an ASCII preview.",
  input: RenderFrameInput,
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

    const sim = runRecipeSimulation(resolved.recipe, args.frame, args.seed, args.script);
    if (!sim.ok) {
      return toolError(sim.message);
    }

    const fb = renderGame(sim.result.final);
    const palette =
      PALETTES.find((p) => p.id === resolved.recipe.skin.palette) ??
      PALETTES.find((p) => p.id === DEFAULT_PALETTE_ID) ??
      PALETTES[0];
    if (!palette) {
      return toolError("No console palettes available.");
    }

    const rgba = toRgba(fb, palette.colors);
    const scaled =
      args.scale === 1
        ? rgba
        : scaleRgba(rgba, LIMITS.screenWidth, LIMITS.screenHeight, args.scale);
    const png = encodePng(
      LIMITS.screenWidth * args.scale,
      LIMITS.screenHeight * args.scale,
      scaled,
    );

    return {
      content: [
        {
          type: "image",
          data: Buffer.from(png).toString("base64"),
          mimeType: "image/png",
        },
        {
          type: "text",
          text: framebufferToAscii(fb, args.asciiMode),
        },
      ],
    };
  },
};
