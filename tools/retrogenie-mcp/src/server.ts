import path from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "node:util";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
} from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { repoRoot } from "./paths";
import { allTools, type ToolDef } from "./registry";

// The launcher imports this file, so the CLI check also accepts the launcher path.
const LAUNCHER_PATH = fileURLToPath(new URL("../bin/retrogenie-mcp.mjs", import.meta.url));
const SELF_PATH = fileURLToPath(import.meta.url);

/**
 * Starts the MCP server on stdin and stdout with the given tools. Stdout carries protocol
 * frames only, so console output from tools is moved to stderr first.
 */
export async function startServer(tools: readonly ToolDef[] = allTools): Promise<void> {
  redirectConsoleToStderr();
  const byName = new Map<string, ToolDef>();
  for (const tool of tools) {
    if (byName.has(tool.name)) throw new Error(`Duplicate tool name: ${tool.name}`);
    byName.set(tool.name, tool);
  }
  const ctx = { repoRoot: repoRoot() };

  const server = new Server(
    { name: "retrogenie-mcp", version: "0.0.0" },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      inputSchema: inputSchemaOf(tool),
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request): Promise<CallToolResult> => {
    const tool = byName.get(request.params.name);
    if (!tool) {
      throw new McpError(ErrorCode.InvalidParams, `Unknown tool: ${request.params.name}`);
    }
    const parsed = tool.input.safeParse(request.params.arguments ?? {});
    if (!parsed.success) {
      const lines = parsed.error.issues.map(
        (issue) => `bad input: ${issue.path.join(".") || "(root)"}: ${issue.message}`,
      );
      return errorResult(lines.join("\n"));
    }
    try {
      const result = await tool.run(parsed.data, ctx);
      return { content: result.content, isError: result.isError };
    } catch (error) {
      logError(`tool ${tool.name} threw`, error);
      return errorResult(`internal error in ${tool.name}: ${errorMessage(error)}`);
    }
  });

  await server.connect(new StdioServerTransport());
}

function inputSchemaOf(tool: ToolDef): { type: "object"; [key: string]: unknown } {
  const schema = z.toJSONSchema(tool.input) as Record<string, unknown>;
  delete schema.$schema;
  return { ...schema, type: "object" };
}

function errorResult(text: string): CallToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function logError(message: string, error: unknown): void {
  const detail = error instanceof Error && error.stack ? error.stack : String(error);
  process.stderr.write(`retrogenie-mcp: ${message}: ${detail}\n`);
}

function redirectConsoleToStderr(): void {
  const toStderr = (...args: unknown[]): void => {
    process.stderr.write(`${format(...args)}\n`);
  };
  console.log = toStderr;
  console.info = toStderr;
  console.debug = toStderr;
}

function isCliEntrypoint(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  const resolved = path.resolve(entry);
  return resolved === SELF_PATH || resolved === LAUNCHER_PATH;
}

if (isCliEntrypoint()) {
  startServer().catch((error: unknown) => {
    logError("server failed to start", error);
    process.exit(1);
  });
}
