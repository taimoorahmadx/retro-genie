import { describe, expect, it } from "vitest";
import { z } from "zod";
import { allTools } from "./registry";

const SNAKE_CASE = /^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/;

interface ToolLike {
  readonly name: unknown;
  readonly description: unknown;
  readonly input: unknown;
  readonly run: unknown;
}

/** Returns one problem string per rule a tool list breaks. Empty means the list is well formed. */
function toolListProblems(tools: readonly ToolLike[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const tool of tools) {
    const label = typeof tool.name === "string" ? tool.name : "<unnamed>";
    if (typeof tool.name !== "string" || !SNAKE_CASE.test(tool.name)) {
      problems.push(`${label}: name is not snake_case`);
    } else if (seen.has(tool.name)) {
      problems.push(`${label}: duplicate name`);
    } else {
      seen.add(tool.name);
    }
    if (typeof tool.description !== "string" || tool.description.trim().length === 0) {
      problems.push(`${label}: description is empty`);
    }
    if (!(tool.input instanceof z.ZodObject)) {
      problems.push(`${label}: input is not a Zod object`);
    } else {
      try {
        const json = z.toJSONSchema(tool.input) as { type?: unknown };
        if (json.type !== "object") problems.push(`${label}: JSON Schema is not an object`);
      } catch (error) {
        problems.push(`${label}: z.toJSONSchema threw ${String(error)}`);
      }
    }
    if (typeof tool.run !== "function") problems.push(`${label}: run is not a function`);
  }
  return problems;
}

describe("registry.ts", () => {
  it("exports allTools as an array", () => {
    expect(Array.isArray(allTools)).toBe(true);
  });

  it("registers exactly the eight Dev Kit and recipe tools", () => {
    expect(allTools.map((t) => t.name).sort()).toEqual([
      "boot_cartridge",
      "list_console_assets",
      "open_playable_preview",
      "render_frame",
      "render_preview",
      "scaffold_cartridge",
      "validate_cartridge",
      "verify_cartridge",
    ]);
  });

  it("every registered tool has a unique snake_case name, a description, a Zod object input, and run", () => {
    expect(toolListProblems(allTools)).toEqual([]);
  });

  it("z.toJSONSchema works on every registered tool input", () => {
    for (const tool of allTools) {
      const json = z.toJSONSchema(tool.input) as { type?: string; properties?: unknown };
      expect(json.type, tool.name).toBe("object");
    }
  });

  it("the well-formedness check can fail: it flags bad names, duplicates, empty descriptions, and non-object inputs", () => {
    const good: ToolLike = {
      name: "good_tool",
      description: "Does a thing.",
      input: z.object({ a: z.string() }),
      run: async () => ({ content: [] }),
    };
    expect(toolListProblems([good])).toEqual([]);
    expect(toolListProblems([{ ...good, name: "BadName" }])).toHaveLength(1);
    expect(toolListProblems([{ ...good, name: "bad-name" }])).toHaveLength(1);
    expect(toolListProblems([good, good])).toHaveLength(1);
    expect(toolListProblems([{ ...good, description: "  " }])).toHaveLength(1);
    expect(toolListProblems([{ ...good, input: z.string() }])).toHaveLength(1);
  });
});
