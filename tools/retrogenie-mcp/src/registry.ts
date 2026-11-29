import type { z } from "zod";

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

/** Every tool the stdio server registers. Tool tasks add entries here. */
export const allTools: ToolDef[] = [];
