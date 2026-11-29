import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";
import { allTools } from "./registry";

const PKG_DIR = fileURLToPath(new URL("..", import.meta.url));
const REPO_ROOT = path.resolve(PKG_DIR, "../..");
const LAUNCHER = "bin/retrogenie-mcp.mjs";

// The fake-tool server runs in its own process: startServer(tools) talks over that
// process's stdio, so the test can use a pipe without touching the vitest process.
const FAKE_SERVER_SCRIPT = `
import { z } from "zod";
import { startServer } from ${JSON.stringify(pathToFileURL(path.join(PKG_DIR, "src/server.ts")).href)};
const text = (t) => ({ content: [{ type: "text", text: t }] });
await startServer([
  {
    name: "echo_count",
    description: "Echoes an integer.",
    input: z.object({ count: z.number().int() }),
    run: async (args) => text("count=" + args.count),
  },
  {
    name: "explode",
    description: "Always throws.",
    input: z.object({}),
    run: async () => {
      throw new Error("boom");
    },
  },
  {
    name: "noisy",
    description: "Writes to console.log, which must not reach stdout.",
    input: z.object({}),
    run: async () => {
      console.log("NOISE-ON-STDOUT");
      return text("noisy ok");
    },
  },
]);
`;

const FAKE_SERVER_ARGS = ["--import", "tsx", "--input-type=module", "-e", FAKE_SERVER_SCRIPT];
const REAL_SERVER_ARGS = [LAUNCHER];

const clients: Client[] = [];
const children: ChildProcessWithoutNullStreams[] = [];

afterEach(async () => {
  while (clients.length > 0) {
    const client = clients.pop();
    if (client) await client.close().catch(() => undefined);
  }
  while (children.length > 0) {
    const child = children.pop();
    if (child && child.exitCode === null) child.kill("SIGKILL");
  }
});

async function connect(args: string[]): Promise<Client> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args,
    cwd: PKG_DIR,
    stderr: "pipe",
  });
  const client = new Client({ name: "retrogenie-smoke", version: "0.0.0" });
  clients.push(client);
  await client.connect(transport);
  return client;
}

interface RawResult {
  stdout: string;
  stderr: string;
  code: number | null;
  signal: NodeJS.Signals | null;
}

/** Sends JSON-RPC messages, waits for `expectedResponses` replies, closes stdin, and reports the exit. */
function rawSession(
  args: string[],
  messages: readonly object[],
  expectedResponses: number,
): Promise<RawResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: PKG_DIR, stdio: "pipe" });
    children.push(child);
    let stdout = "";
    let stderr = "";
    let stdinClosed = false;
    const responseCount = (): number =>
      stdout.split("\n").filter((line) => /"id"\s*:/.test(line) && !/"method"\s*:/.test(line))
        .length;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`rawSession timed out. stdout so far: ${stdout}\nstderr: ${stderr}`));
    }, 25_000);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      if (!stdinClosed && responseCount() >= expectedResponses) {
        stdinClosed = true;
        child.stdin.end();
      }
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, code, signal });
    });
    for (const message of messages) child.stdin.write(`${JSON.stringify(message)}\n`);
  });
}

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: LATEST_PROTOCOL_VERSION,
    capabilities: {},
    clientInfo: { name: "retrogenie-smoke", version: "0.0.0" },
  },
};
const INITIALIZED = { jsonrpc: "2.0", method: "notifications/initialized" };

function parseFrames(stdout: string): Array<Record<string, unknown>> {
  const lines = stdout.split("\n").filter((line) => line.length > 0);
  return lines.map((line) => {
    const frame: unknown = JSON.parse(line);
    expect(frame, `stdout line is not a JSON object: ${line}`).toBeTypeOf("object");
    expect((frame as { jsonrpc?: unknown }).jsonrpc, `not a JSON-RPC frame: ${line}`).toBe("2.0");
    return frame as Record<string, unknown>;
  });
}

// The SDK's callTool result is a union (one member has `toolResult` instead of
// `content`), so the parameter is `object` and `content` is read after a cast.
function textOf(result: object): string {
  const content = (result as { content?: unknown }).content;
  const blocks = (content ?? []) as Array<{ type: string; text?: string }>;
  return blocks
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");
}

describe("node bin/retrogenie-mcp.mjs", () => {
  it("answers initialize and lists the registered tools with JSON Schemas", async () => {
    const client = await connect(REAL_SERVER_ARGS);
    expect(client.getServerCapabilities()?.tools).toBeDefined();
    expect(client.getServerVersion()?.name).toBeTypeOf("string");

    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(allTools.map((tool) => tool.name).sort());
    for (const tool of tools) {
      expect(tool.description, tool.name).toBeTruthy();
      expect(tool.inputSchema.type, tool.name).toBe("object");
    }
  });

  it("writes only JSON-RPC frames to stdout and exits 0 when stdin closes", async () => {
    const result = await rawSession(
      REAL_SERVER_ARGS,
      [INITIALIZE, INITIALIZED, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} }],
      2,
    );
    expect(result.code, result.stderr).toBe(0);
    expect(result.signal).toBeNull();
    const frames = parseFrames(result.stdout);
    expect(frames.map((frame) => frame.id).sort()).toEqual([1, 2]);
    const list = frames.find((frame) => frame.id === 2) as { result?: { tools?: unknown[] } };
    expect(Array.isArray(list.result?.tools)).toBe(true);
  });
});

describe("startServer with fake tools", () => {
  it("lists the fake tools with JSON Schemas built from their Zod inputs", async () => {
    const client = await connect(FAKE_SERVER_ARGS);
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(["echo_count", "explode", "noisy"]);
    const echo = tools.find((tool) => tool.name === "echo_count");
    expect(echo?.inputSchema.type).toBe("object");
    expect(Object.keys(echo?.inputSchema.properties ?? {})).toEqual(["count"]);
  });

  it("returns isError naming the bad field for bad arguments, and keeps answering", async () => {
    const client = await connect(FAKE_SERVER_ARGS);

    const bad = await client.callTool({ name: "echo_count", arguments: { count: "not a number" } });
    expect(bad.isError).toBe(true);
    expect(textOf(bad)).toContain("count");

    const missing = await client.callTool({ name: "echo_count", arguments: {} });
    expect(missing.isError).toBe(true);
    expect(textOf(missing)).toContain("count");

    const good = await client.callTool({ name: "echo_count", arguments: { count: 7 } });
    expect(good.isError).toBeFalsy();
    expect(textOf(good)).toContain("count=7");
  });

  it("returns isError without a stack trace when a tool throws, and keeps answering", async () => {
    const client = await connect(FAKE_SERVER_ARGS);

    const thrown = await client.callTool({ name: "explode", arguments: {} });
    expect(thrown.isError).toBe(true);
    expect(textOf(thrown)).toContain("boom");
    expect(textOf(thrown)).not.toMatch(/\n\s+at /);

    const after = await client.callTool({ name: "echo_count", arguments: { count: 1 } });
    expect(after.isError).toBeFalsy();
    expect(textOf(after)).toContain("count=1");
  });

  it("calls verify_cartridge and render_preview on hello-ghost over the real stdio server", async () => {
    const client = await connect(REAL_SERVER_ARGS);

    const verifyRes = await client.callTool({
      name: "verify_cartridge",
      arguments: { slug: "hello-ghost" },
    });
    expect(verifyRes.isError).toBeFalsy();
    const verifyPayload = JSON.parse(textOf(verifyRes)) as { ok: boolean; slug: string };
    expect(verifyPayload.ok).toBe(true);
    expect(verifyPayload.slug).toBe("hello-ghost");

    const previewRes = await client.callTool({
      name: "render_preview",
      arguments: { slug: "hello-ghost", frame: 0, scale: 1 },
    });
    expect(previewRes.isError).toBeFalsy();
    const blocks = previewRes.content as Array<{ type: string; mimeType?: string; text?: string }>;
    expect(blocks[0]?.type).toBe("image");
    expect(blocks[0]?.mimeType).toBe("image/png");
    expect(blocks[1]?.type).toBe("text");
    expect((blocks[1]?.text ?? "").length).toBeGreaterThan(0);
  }, 60_000);

  it("sends console.log output from a tool to stderr, not stdout", async () => {
    const result = await rawSession(
      FAKE_SERVER_ARGS,
      [
        INITIALIZE,
        INITIALIZED,
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "noisy", arguments: {} },
        },
      ],
      2,
    );
    expect(result.code, result.stderr).toBe(0);
    expect(result.stdout).not.toContain("NOISE-ON-STDOUT");
    expect(result.stderr).toContain("NOISE-ON-STDOUT");
    const frames = parseFrames(result.stdout);
    expect(frames.map((frame) => frame.id).sort()).toEqual([1, 2]);
  });
});

describe(".kiro/settings/mcp.json", () => {
  const raw = readFileSync(path.join(REPO_ROOT, ".kiro/settings/mcp.json"), "utf8");
  const config = JSON.parse(raw) as {
    mcpServers?: Record<string, { command?: string; args?: string[]; cwd?: string }>;
  };

  it("registers retrogenie-mcp next to sprite-smith", () => {
    expect(Object.keys(config.mcpServers ?? {})).toEqual(
      expect.arrayContaining(["retrogenie-mcp", "sprite-smith"]),
    );
  });

  it("starts retrogenie-mcp with node and a relative launcher path that exists (R6.10)", () => {
    const entry = config.mcpServers?.["retrogenie-mcp"];
    expect(entry?.command).toBe("node");
    const args = entry?.args ?? [];
    const launcher = args.find((arg) => arg.endsWith("bin/retrogenie-mcp.mjs"));
    expect(launcher, "args must name bin/retrogenie-mcp.mjs").toBeDefined();
    expect(existsSync(path.join(REPO_ROOT, launcher ?? "missing"))).toBe(true);
    for (const arg of args) {
      expect(path.isAbsolute(arg), arg).toBe(false);
      expect(arg, arg).not.toMatch(/^[A-Za-z]:[\\/]/);
      expect(arg, arg).not.toContain("\\");
      expect(arg, arg).not.toContain("..");
    }
    expect(entry?.cwd === undefined || !path.isAbsolute(entry.cwd)).toBe(true);
  });

  it("contains no absolute home or drive path anywhere in the file", () => {
    expect(raw).not.toMatch(/\/home\/|\/Users\/|[A-Za-z]:\\\\/);
  });
});
