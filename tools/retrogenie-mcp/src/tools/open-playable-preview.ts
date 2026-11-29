import { z } from "zod";
import { DEV_SERVER_COMMAND, type EnsureDevServerOptions, ensureDevServer } from "../dev-server";
import { parseSlug } from "../paths";
import { toolError, toolJson } from "../recipe-input";
import type { ToolContext, ToolDef, ToolResult } from "../registry";

const OpenPlayablePreviewInput = z.object({
  slug: z.string(),
});

export interface OpenPlayablePreviewOptions {
  readonly devServer?: EnsureDevServerOptions | undefined;
  /** Test hook: replaces the process start. */
  readonly startDevServer?: EnsureDevServerOptions["start"];
  readonly waitMs?: number | undefined;
  readonly pollMs?: number | undefined;
}

/**
 * Returns the playable `?cart=<slug>` URL of the `@retrogenie/web` dev server. When none runs,
 * it starts one from the repo root and waits for it, so a Power-only session needs no second terminal.
 */
export async function openPlayablePreview(
  args: z.infer<typeof OpenPlayablePreviewInput>,
  ctx: ToolContext,
  options?: OpenPlayablePreviewOptions,
): Promise<ToolResult> {
  let slug: string;
  try {
    slug = parseSlug(args.slug);
  } catch (err) {
    return toolError(err instanceof Error ? err.message : String(err));
  }

  const server = await ensureDevServer(ctx.repoRoot, {
    ...options?.devServer,
    start: options?.startDevServer ?? options?.devServer?.start,
    waitMs: options?.waitMs ?? options?.devServer?.waitMs,
    pollMs: options?.pollMs ?? options?.devServer?.pollMs,
  });
  if (server === null) {
    return toolError(
      `The dev server did not start. Run \`pnpm devkit\` in the RetroGenie checkout (it runs \`${DEV_SERVER_COMMAND}\`), then call this tool again.`,
    );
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
    "Returns the playable preview URL for a cartridge slug. Starts the @retrogenie/web dev server first when none is running.",
  input: OpenPlayablePreviewInput,
  run: (args, ctx) => openPlayablePreview(args, ctx),
};
