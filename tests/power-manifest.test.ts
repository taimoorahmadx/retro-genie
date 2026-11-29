// Spec dev-kit, task 5.2 (R11.1, R11.2, R11.7, R11.8): the Power's manifest files are well formed.
import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const powerDir = resolve(repoRoot, "powers/retrogenie-dev-kit");

// The Agent Plugins placeholder Kiro expands in args; built from parts so lint does not mistake it for a template.
const PLUGIN_ROOT = "$" + "{PLUGIN_ROOT}";
const MCP_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json";
const EXPECTED_TOOLS = [
  "boot_cartridge",
  "list_console_assets",
  "open_playable_preview",
  "render_frame",
  "render_preview",
  "scaffold_cartridge",
  "validate_cartridge",
  "verify_cartridge",
];
function readJson(file: string): unknown {
  return JSON.parse(readFileSync(resolve(powerDir, file), "utf8"));
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  expect(typeof value === "object" && value !== null && !Array.isArray(value), what).toBe(true);
  return value as Record<string, unknown>;
}

/** Front matter keys of a SKILL.md: the `key: value` lines between the first two `---` lines. */
function frontMatter(text: string): Record<string, string> {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  expect(match, "SKILL.md must start with front matter").not.toBeNull();
  const out: Record<string, string> = {};
  for (const line of ((match as RegExpExecArray)[1] ?? "").split(/\r?\n/)) {
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(line);
    if (kv) out[kv[1] as string] = (kv[2] as string).trim();
  }
  return out;
}

/** Starts the server with a clean environment, asks for tools/list over stdio, and returns the sorted tool names. */
function mcpSession(
  args: string[],
  cwd: string,
  env: Record<string, string>,
): Promise<{ tools: string[]; stderr: string }> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, args, {
      cwd,
      env: { PATH: process.env.PATH ?? "", ...env },
      stdio: "pipe",
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`MCP session timed out. stdout: ${stdout}\nstderr: ${stderr}`));
    }, 25_000);
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      for (const line of stdout.split("\n")) {
        if (!line.includes('"tools"')) continue;
        const frame = JSON.parse(line) as { result?: { tools?: { name: string }[] } };
        const tools = frame.result?.tools?.map((tool) => tool.name).sort();
        if (tools) {
          clearTimeout(timer);
          child.kill("SIGKILL");
          resolvePromise({ tools, stderr });
        }
      }
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      reject(new Error(`server exited (${code}) before listing tools. stderr: ${stderr}`));
    });
    const send = (message: object): void => {
      child.stdin.write(`${JSON.stringify(message)}\n`);
    };
    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "power-manifest-test", version: "0.0.0" },
      },
    });
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
  });
}
describe("Power manifest (task 5.2)", () => {
  it("plugin.json parses and has name, version, description, and keywords", () => {
    const plugin = asRecord(readJson("plugin.json"), "plugin.json is an object");
    expect(plugin.name).toBe("retrogenie-dev-kit");
    expect(typeof plugin.version).toBe("string");
    expect(String(plugin.version).length).toBeGreaterThan(0);
    expect(typeof plugin.description).toBe("string");
    expect(String(plugin.description).length).toBeGreaterThan(0);
    expect(Array.isArray(plugin.keywords)).toBe(true);
  });

  it("plugin.json has at least one activation keyword, all non-empty strings, including retrogenie", () => {
    const plugin = asRecord(readJson("plugin.json"), "plugin.json is an object");
    const keywords = plugin.keywords as unknown[];
    expect(keywords.length).toBeGreaterThanOrEqual(1);
    for (const keyword of keywords) {
      expect(typeof keyword).toBe("string");
      expect((keyword as string).trim().length).toBeGreaterThan(0);
    }
    expect(keywords).toContain("retrogenie");
  });

  it("the skills folder holds create-game, playtest-and-polish, and sprite-artist, each with a SKILL.md that has name and description", () => {
    const skillsDir = resolve(powerDir, "skills");
    const folders = readdirSync(skillsDir)
      .filter((entry) => statSync(resolve(skillsDir, entry)).isDirectory())
      .sort();
    for (const required of ["create-game", "playtest-and-polish", "sprite-artist"]) {
      expect(folders, `skills/${required} is missing`).toContain(required);
    }
    for (const folder of folders) {
      const skillFile = resolve(skillsDir, folder, "SKILL.md");
      expect(existsSync(skillFile), `skills/${folder}/SKILL.md is missing`).toBe(true);
      const meta = frontMatter(readFileSync(skillFile, "utf8"));
      expect(meta.name, `skills/${folder} front matter name`).toBe(folder);
      expect(
        (meta.description ?? "").length,
        `skills/${folder} front matter description`,
      ).toBeGreaterThan(0);
    }
  });

  it("mcp.json carries the Agent Plugins $schema and one stdio server, retrogenie-devkit, that starts the bundled launcher through the PLUGIN_ROOT placeholder", () => {
    const mcp = asRecord(readJson("mcp.json"), "mcp.json is an object");
    expect(mcp.$schema).toBe(MCP_SCHEMA);
    const servers = asRecord(mcp.mcpServers, "mcpServers is an object");
    expect(Object.keys(servers)).toEqual(["retrogenie-devkit"]);
    const server = asRecord(servers["retrogenie-devkit"], "server entry is an object");
    expect(server.type).toBe("stdio");
    expect(server.command).toBe("node");
    expect(server.args).toEqual([`${PLUGIN_ROOT}/bin/launch.mjs`]);
    expect(JSON.stringify(mcp), "no checkout path in mcp.json").not.toContain("retrogenie-mcp.mjs");
  });
});
describe("Power launcher from an installed copy (review item 1)", () => {
  let installed = "";
  beforeAll(() => {
    // Kiro copies a local-path Power into ~/.kiro/powers/installed/, so test the copy, not the checkout.
    installed = mkdtempSync(join(tmpdir(), "retrogenie-power-"));
    cpSync(powerDir, installed, { recursive: true });
  });
  afterAll(() => {
    rmSync(installed, { recursive: true, force: true });
  });
  function serverArgs(): string[] {
    const mcp = readJson("mcp.json") as { mcpServers: Record<string, { args: string[] }> };
    const args = mcp.mcpServers["retrogenie-devkit"]?.args ?? [];
    return args.map((arg) => arg.replaceAll(PLUGIN_ROOT, installed));
  }
  it("starts from the copy with RETROGENIE_ROOT set and lists all 8 tools", async () => {
    const result = await mcpSession(serverArgs(), installed, {
      RETROGENIE_ROOT: repoRoot,
      PLUGIN_ROOT: installed,
    });
    expect(result.tools).toEqual(EXPECTED_TOOLS);
  });
  it("finds the checkout by walking up from the working directory when RETROGENIE_ROOT is unset", async () => {
    const result = await mcpSession(serverArgs(), resolve(repoRoot, "apps/web"), {
      PLUGIN_ROOT: installed,
    });
    expect(result.tools).toEqual(EXPECTED_TOOLS);
  });
  it("falls back to the workspace folder Kiro records when the working directory is the installed copy", async () => {
    // Kiro starts a Power server inside the installed copy, so neither RETROGENIE_ROOT nor the cwd helps.
    const home = mkdtempSync(join(tmpdir(), "retrogenie-home-"));
    try {
      const storageDir = join(home, ".config", "Kiro", "User", "globalStorage");
      mkdirSync(storageDir, { recursive: true });
      writeFileSync(
        join(storageDir, "storage.json"),
        JSON.stringify({
          backupWorkspaces: { folders: [{ folderUri: pathToFileURL(repoRoot).href }] },
        }),
      );
      const result = await mcpSession(serverArgs(), installed, {
        PLUGIN_ROOT: installed,
        HOME: home,
      });
      expect(result.tools).toEqual(EXPECTED_TOOLS);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
  it("exits with one line that names RETROGENIE_ROOT when no checkout is found", () => {
    const outside = mkdtempSync(join(tmpdir(), "retrogenie-none-"));
    try {
      const run = spawnSync(process.execPath, serverArgs(), {
        cwd: outside,
        env: { PATH: process.env.PATH ?? "", PLUGIN_ROOT: installed, HOME: outside },
        encoding: "utf8",
        timeout: 20_000,
      });
      expect(run.status).not.toBe(0);
      const lines = run.stderr.split("\n").filter((line) => line.trim() !== "");
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain("RETROGENIE_ROOT");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
  it("rejects a RETROGENIE_ROOT that is not a RetroGenie checkout, in one line", () => {
    const outside = mkdtempSync(join(tmpdir(), "retrogenie-bad-"));
    try {
      const run = spawnSync(process.execPath, serverArgs(), {
        cwd: outside,
        env: { PATH: process.env.PATH ?? "", RETROGENIE_ROOT: outside, HOME: outside },
        encoding: "utf8",
        timeout: 20_000,
      });
      expect(run.status).not.toBe(0);
      const lines = run.stderr.split("\n").filter((line) => line.trim() !== "");
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain("RETROGENIE_ROOT");
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
