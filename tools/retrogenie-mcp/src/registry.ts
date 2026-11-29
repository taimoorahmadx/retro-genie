import type { z } from "zod";
import { bootCartridgeTool } from "./tools/boot-cartridge";
import { listConsoleAssetsTool } from "./tools/list-console-assets";
import { openPlayablePreviewTool } from "./tools/open-playable-preview";
import { renderFrameTool } from "./tools/render-frame";
import { renderPreviewTool } from "./tools/render-preview";
import { scaffoldCartridgeTool } from "./tools/scaffold-cartridge";
import { validateCartridgeTool } from "./tools/validate-cartridge";
import { verifyCartridgeTool } from "./tools/verify-cartridge";

/** Content the server maps to MCP result blocks. Text and PNG images are the only kinds tools return. */
export type ContentBlock =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "image"; readonly data: string; readonly mimeType: string };

export interface ToolResult {
  readonly content: ContentBlock[];
  readonly isError?: boolean;
}

export interface ToolContext {
  readonly repoRoot: string;
}

/**
 * One MCP tool. The server turns `input` into the JSON Schema it advertises and checks
 * every call against it before `run` sees the arguments. Tools never import the MCP SDK.
 */
export interface ToolDef<I extends z.ZodObject = z.ZodObject> {
  readonly name: string;
  readonly description: string;
  readonly input: I;
  run(args: z.infer<I>, ctx: ToolContext): Promise<ToolResult>;
}

/** Every tool the stdio server registers. */
export const allTools: ToolDef[] = [
  validateCartridgeTool as unknown as ToolDef,
  bootCartridgeTool as unknown as ToolDef,
  renderFrameTool as unknown as ToolDef,
  scaffoldCartridgeTool as unknown as ToolDef,
  listConsoleAssetsTool as unknown as ToolDef,
  renderPreviewTool as unknown as ToolDef,
  openPlayablePreviewTool as unknown as ToolDef,
  verifyCartridgeTool as unknown as ToolDef,
];
