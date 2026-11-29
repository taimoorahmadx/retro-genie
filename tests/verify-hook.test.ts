// Spec dev-kit, task 4.16: the save hook that verifies a cartridge (R10.1, R10.2, R10.3).
// The spike picks the hook kind (shell command, manual, or agent), so these tests
// accept any of the three and pin what must hold for all of them.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const hookPath = ".kiro/hooks/verify-cartridge-on-save.json";

interface HookAction {
  type: string;
  prompt?: string;
  command?: string;
}
interface Hook {
  name: string;
  trigger: string;
  description: string;
  matcher?: string;
  action: HookAction;
}
interface HookFile {
  version: string;
  hooks: Hook[];
}

function readText(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

const hookFile = JSON.parse(readText(hookPath)) as HookFile;
const hook = hookFile.hooks[0] as Hook;

// The text the hook hands to Kiro: the command for a shell hook, the prompt for an agent hook.
function actionText(h: Hook): string {
  return h.action.type === "agent" ? (h.action.prompt ?? "") : (h.action.command ?? "");
}

// The save matcher only exists on a PostFileSave hook; a manual hook has none.
function saveMatcher(h: Hook): RegExp | null {
  return h.trigger === "PostFileSave" ? new RegExp(h.matcher ?? "") : null;
}

describe("verify-cartridge-on-save hook (task 4.16)", () => {
  it("parses as JSON in the same shape as the repo's other hooks", () => {
    const other = JSON.parse(readText(".kiro/hooks/log-kiro-config-change.json")) as HookFile;
    expect(hookFile.version).toBe(other.version);
    expect(Object.keys(hookFile).sort()).toEqual(Object.keys(other).sort());
    expect(hookFile.hooks).toHaveLength(1);
    expect(typeof hook.name).toBe("string");
    expect(hook.name.length).toBeGreaterThan(0);
    expect(typeof hook.trigger).toBe("string");
    expect(hook.trigger.length).toBeGreaterThan(0);
    expect(typeof hook.description).toBe("string");
    expect(hook.description.length).toBeGreaterThan(0);
    expect(typeof hook.action.type).toBe("string");
    expect(actionText(hook).length).toBeGreaterThan(0);
  });

  it("has a matcher that compiles when the trigger is PostFileSave", () => {
    if (hook.trigger !== "PostFileSave") return; // manual hook: no save matcher
    expect(typeof hook.matcher).toBe("string");
    expect(() => new RegExp(hook.matcher as string)).not.toThrow();
  });

  it("matches a cartridge source file with forward slashes", () => {
    const re = saveMatcher(hook);
    if (re === null) return;
    expect(re.test("cartridges/hello-ghost/game.ts")).toBe(true);
  });

  it("matches a cartridge source file with backslashes", () => {
    const re = saveMatcher(hook);
    if (re === null) return;
    expect(re.test("cartridges\\hello-ghost\\game.ts")).toBe(true);
  });

  it("does not match the lint fixtures folder", () => {
    const re = saveMatcher(hook);
    if (re === null) return;
    expect(re.test("cartridges/lint-fixtures/x.ts")).toBe(false);
  });

  it("does not match saves outside cartridges/ (R10.3)", () => {
    const re = saveMatcher(hook);
    if (re === null) return;
    expect(re.test("packages/devkit/src/index.ts")).toBe(false);
    expect(re.test("apps/web/src/main.tsx")).toBe(false);
  });

  it("runs pnpm verify:cartridge, with the saved path or --changed for a command hook", () => {
    const text = actionText(hook);
    expect(text).toContain("pnpm verify:cartridge");
    if (hook.action.type !== "agent") {
      // The path substitution syntax depends on what Kiro supports, so accept the common forms.
      expect(text).toMatch(/--changed|\$\{?\w|\{\{|%\w/);
    }
  });

  it("never names an MCP tool or the MCP server", () => {
    const whole = JSON.stringify(hook.action) + hook.description;
    expect(whole).not.toMatch(/mcp/i);
    expect(whole).not.toMatch(/\b(verify_cartridge|render_preview|open_playable_preview)\b/);
  });

  it("contains no file-editing instruction", () => {
    const text = actionText(hook);
    // Drop sentences that forbid editing ("edit no file", "do not modify") before scanning.
    const affirmative = text
      .split(/[.\n;]+/)
      .filter((s) => !/\b(not|never|no|without|don't)\b/i.test(s))
      .join(". ");
    expect(affirmative).not.toMatch(
      /\b(edit|modify|change|rewrite|fix|patch|delete|create)\s+(the |a |any |that |this )?(file|source|code)/i,
    );
    expect(text).not.toMatch(/\b(fs_write|str_replace|fs_append)\b/);
    if (hook.action.type !== "agent") {
      expect(text).not.toMatch(/\bsed\s+-i\b|\brm\s|\bgit\s+(add|commit|checkout|reset)\b|>/);
    }
  });

  it("states the cost of one agent turn per save in the description of an agent hook", () => {
    if (hook.action.type !== "agent") return; // shell and manual hooks start no agent turn
    expect(hook.description).toMatch(/agent turn/i);
    expect(hook.description).toMatch(/\b(per|each|every)\s+save\b/i);
  });
});
