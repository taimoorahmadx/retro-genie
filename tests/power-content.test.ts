// Spec dev-kit, task 5.2 (R11.3, R11.4, R11.6, R11.7): what the Power files say, and what they must not contain.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const powerDir = resolve(repoRoot, "powers/retrogenie-dev-kit");

/** The only URLs a Power file may hold: the docs link in the README and the schema keys of plugin.json and mcp.json. */
const ALLOWED_URLS: Readonly<Record<string, readonly string[]>> = {
  "README.md": ["https://kiro.dev/docs/powers"],
  "plugin.json": ["https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"],
  "mcp.json": ["https://agent-plugins.org/schemas/1.0.0/mcp.schema.json"],
};

const BUG_CLASSES = [
  "state_mutation",
  "random",
  "wall_clock",
  "unstable_render",
  "float_math",
  "nondeterminism_unknown",
] as const;

function listFiles(dir: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    const relative = prefix === "" ? entry : `${prefix}/${entry}`;
    if (statSync(join(dir, entry)).isDirectory())
      out.push(...listFiles(join(dir, entry), relative));
    else out.push(relative);
  }
  return out;
}

function read(relative: string): string {
  return readFileSync(resolve(powerDir, relative), "utf8");
}

describe("Power content (task 5.2)", () => {
  it("holds no user path, no URL beyond the allow-list, and no secret in any Power file", () => {
    const files = listFiles(powerDir);
    expect(files).toContain("plugin.json");
    expect(files).toContain("README.md");
    const secretShape =
      /(api[_-]?key|secret|token|password)["']?\s*[:=]\s*["']?[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{20,}/i;
    for (const file of files) {
      const text = read(file);
      for (const banned of ["/home/", "/Users/", "C:\\"]) {
        expect(text.includes(banned), `${file} contains ${banned}`).toBe(false);
      }
      const allowed = ALLOWED_URLS[file] ?? [];
      const urls = text.match(/https?:\/\/[^\s)"'<>\]`]+/g) ?? [];
      for (const rawUrl of urls) {
        const url = rawUrl.replace(/[.,;:!?]+$/, "");
        expect(allowed.includes(url), `${file} contains a URL outside the allow-list: ${url}`).toBe(
          true,
        );
      }
      expect(secretShape.test(text), `${file} looks like it holds a secret`).toBe(false);
    }
  });

  it("create-game names the scaffold, verify, preview, and defineCartridge steps and the #c= and QR rule", () => {
    const text = read("skills/create-game/SKILL.md");
    for (const name of [
      "scaffold_cartridge",
      "verify_cartridge",
      "open_playable_preview",
      "defineCartridge",
    ]) {
      expect(text, `create-game must name ${name}`).toContain(name);
    }
    expect(text, "create-game must name #c=").toContain("#c=");
    expect(text, "create-game must mention QR codes").toMatch(/QR/);
    expect(text.toLowerCase(), "create-game must say code cartridges never go there").toMatch(
      /never/,
    );
  });

  it("playtest-and-polish names render_preview and every Bug_Class", () => {
    const text = read("skills/playtest-and-polish/SKILL.md");
    expect(text).toContain("render_preview");
    for (const bugClass of BUG_CLASSES) {
      expect(text, `playtest-and-polish must name ${bugClass}`).toContain(bugClass);
    }
  });

  it("both skills state the determinism rules", () => {
    for (const skill of ["create-game", "playtest-and-polish"]) {
      const text = read(`skills/${skill}/SKILL.md`);
      expect(text.toLowerCase(), `${skill} must say determinism`).toContain("determinis");
      expect(text, `${skill} must name Math.random`).toContain("Math.random");
      expect(text, `${skill} must name Date`).toMatch(/\bDate\b/);
      expect(text.toLowerCase(), `${skill} must name fixed-point`).toContain("fixed-point");
    }
  });

  it("the first paragraph of the README says the Power works only inside a RetroGenie checkout", () => {
    const readme = read("README.md").replace(/\r\n/g, "\n");
    const paragraphs = readme
      .split(/\n\s*\n/)
      .map((block) => block.trim())
      .filter((block) => block.length > 0 && !block.startsWith("#"));
    expect(paragraphs.length).toBeGreaterThan(0);
    expect(paragraphs[0]).toContain("only inside a RetroGenie checkout");
  });
  it("the README install section has at most 3 numbered steps, no hand edit, and the manual verify line", () => {
    const readme = read("README.md").replace(/\r\n/g, "\n");
    const section = /## Install[^\n]*\n([\s\S]*?)(?=\n## |$)/.exec(readme);
    expect(section, "README needs an Install section").not.toBeNull();
    const body = (section as RegExpExecArray)[1] ?? "";
    const steps = body.split("\n").filter((line) => /^\d+\.\s/.test(line));
    expect(steps.length).toBeGreaterThanOrEqual(1);
    expect(steps.length).toBeLessThanOrEqual(3);
    expect(readme.toLowerCase(), "no hand edit of the installed copy").not.toContain(
      "~/.kiro/powers/installed",
    );
    expect(readme).toContain("RETROGENIE_ROOT");
    expect(readme).toMatch(/only on Kiro's own saves/);
    expect(readme).toContain("pnpm verify:cartridge <slug>");
  });
  it("create-game and playtest-and-polish say the save hook fires only on Kiro's own saves and give the manual check", () => {
    for (const skill of ["create-game", "playtest-and-polish"]) {
      const text = read(`skills/${skill}/SKILL.md`);
      expect(text, `${skill} must name the manual check`).toContain("pnpm verify:cartridge <slug>");
      expect(text, `${skill} must say who triggers the hook`).toMatch(/only on Kiro's own saves/);
    }
  });
});
