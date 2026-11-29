import { z } from "zod";
import { type FindDevServerOptions, findDevServer } from "../dev-server";
import { parseSlug } from "../paths";
import { toolError, toolJson } from "../recipe-input";
import type { ToolContext, ToolDef, ToolResult } from "../registry";

const START_COMMAND = "pnpm --filter @retrogenie/web dev";

const OpenPlayablePreviewInput = z.object({
  slug: z.string(),
});

export interface OpenPlayablePreviewOptions {
  readonly devServer?: FindDevServerOptions | undefined;
}

/**
 * Locates the running `@retrogenie/web` dev server and returns the playable `?cart=<slug>` URL
 * or the command to start the dev server (never starting a background process itself).
 */
export async function openPlayablePreview(
  args: z.infer<typeof OpenPlayablePreviewInput>,
  _ctx: ToolContext,
  options?: OpenPlayablePreviewOptions,
): Promise<ToolResult> {
  let slug: string;
  try {
    slug = parseSlug(args.slug);
  } catch (err) {
    return toolError(err instanceof Error ? err.message : String(err));
  }

  const server = await findDevServer(options?.devServer);
  if (server === null) {
    return toolJson({
      startCommand: START_COMMAND,
    });
  }

  if (!server.cartridges.includes(slug)) {
    return toolError(
      `slug not found by the dev server: "${slug}". Available: ${server.cartridges.join(", ") || "none"}.`,
    );
  }

  return toolJson({
    url: `${server.origin}/?cart=${slug}`,
    instruction: "Run Browser: Open Integrated Browser with this URL.",
  });
}

export const openPlayablePreviewTool: ToolDef<typeof OpenPlayablePreviewInput> = {
  name: "open_playable_preview",
  description:
    "Finds the running @retrogenie/web dev server and returns the playable preview URL for a cartridge slug, or the command to start the server.",
  input: OpenPlayablePreviewInput,
  run: (args, ctx) => openPlayablePreview(args, ctx),
};

