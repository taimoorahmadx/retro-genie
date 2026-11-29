// Spec dev-kit, task 5.2 (R11.1, R11.2, R11.7, R11.8): the Power's manifest files are well formed.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const powerDir = resolve(repoRoot, "powers/retrogenie-dev-kit");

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

  it("mcp.json registers one server, retrogenie-devkit, started with node on a relative path to an existing file", () => {
    const mcp = asRecord(readJson("mcp.json"), "mcp.json is an object");
    const servers = asRecord(mcp.mcpServers, "mcpServers is an object");
    expect(Object.keys(servers)).toEqual(["retrogenie-devkit"]);
    const server = asRecord(servers["retrogenie-devkit"], "server entry is an object");
    expect(server.command).toBe("node");
    expect(Array.isArray(server.args)).toBe(true);
    const args = server.args as unknown[];
    expect(args.length).toBeGreaterThanOrEqual(1);
    const scriptPath = args[0];
    expect(typeof scriptPath).toBe("string");
    const script = scriptPath as string;
    expect(isAbsolute(script) || script.startsWith("~") || /^[A-Za-z]:[\\/]/.test(script)).toBe(
      false,
    );
    expect(existsSync(resolve(repoRoot, script)), `${script} must exist from the repo root`).toBe(
      true,
    );
  });
});
