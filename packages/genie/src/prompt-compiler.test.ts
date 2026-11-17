import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SFX_PRESET_IDS } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { type BuildMode, compileSystemPrompt, type PromptSources } from "./prompt-compiler";
import { BLOCK_LABELS } from "./user-prompt";

// Spec: ai-edit-pipeline, task 1.2. Requirements 1.1, 1.2, 1.3, 1.7, 1.8, 3.2, 5.2, 5.3 (design C1).
// Task 1.4 adds the sound preset list check (design C4: a compact sound names an SFX_PRESET_IDS id).

const MODES: readonly BuildMode[] = ["dev", "release"];

const sources = (consoleSpec: string | null, aiEditRules: string | null): PromptSources => ({
  consoleSpec,
  aiEditRules,
});

const CLEAN = sources("# Console\nconsole body\n", "# Rules\nrules body\n");

const readSteering = (name: string): string =>
  readFileSync(fileURLToPath(new URL(`../../../.kiro/steering/${name}`, import.meta.url)), "utf8");

describe("compileSystemPrompt: stripping (R1.1)", () => {
  it.each(MODES)("keeps both bodies in order, console spec first, in %s mode", (mode) => {
    const result = compileSystemPrompt(CLEAN, mode);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { prompt, warnings } = result.value;
    expect(warnings).toEqual([]);
    expect(prompt).toContain("console body");
    expect(prompt).toContain("rules body");
    expect(prompt.indexOf("console body")).toBeLessThan(prompt.indexOf("rules body"));
  });

  it.each(MODES)("strips the leading front matter block in %s mode", (mode) => {
    const front = '---\ninclusion: always\nfileMatchPattern: ["x"]\n---\n# Console\nbody one\n';
    const result = compileSystemPrompt(sources(front, "---\nname: rules\n---\nbody two\n"), mode);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.prompt).not.toContain("inclusion");
    expect(result.value.prompt).not.toContain("fileMatchPattern");
    expect(result.value.prompt).not.toContain("name: rules");
    expect(result.value.prompt).toContain("body one");
    expect(result.value.prompt).toContain("body two");
    expect(result.value.warnings).toEqual([]);
  });

  it.each(MODES)(
    "strips one-line, multi-line, and repeated closed comments silently in %s mode",
    (mode) => {
      const consoleSpec = [
        "<!-- one line note -->",
        "# Console",
        "<!--",
        "DEV NOTES: multi",
        "line note",
        "-->",
        "keep this <!-- inline --> and this <!-- again --> too",
        "",
      ].join("\n");
      const result = compileSystemPrompt(sources(consoleSpec, "<!-- r -->\nrules body\n"), mode);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      const { prompt, warnings } = result.value;
      expect(warnings).toEqual([]);
      expect(prompt).not.toContain("<!--");
      expect(prompt).not.toContain("-->");
      expect(prompt).not.toContain("DEV NOTES");
      expect(prompt).not.toContain("one line note");
      expect(prompt).not.toContain("inline");
      expect(prompt).toContain("# Console");
      expect(prompt).toContain("keep this");
      expect(prompt).toContain("too");
      expect(prompt).toContain("rules body");
    },
  );

  it.each(MODES)(
    "ignores a (proposed) marker inside a closed comment or the front matter in %s mode",
    (mode) => {
      const consoleSpec = "---\nnote: (proposed)\n---\n<!-- values (proposed) here -->\nbody\n";
      const rules = "<!--\nline (Proposed)\n-->\nbody\n";
      const result = compileSystemPrompt(sources(consoleSpec, rules), mode);
      expect(result.ok).toBe(true);
      if (!result.ok) {
        return;
      }
      expect(result.value.warnings).toEqual([]);
      expect(result.value.prompt.toLowerCase()).not.toContain("(proposed)");
    },
  );
});

describe("compileSystemPrompt: (proposed) markers (R1.2, R1.3)", () => {
  it("release mode fails with a note that carries the file and the original line number", () => {
    const consoleSpec = "# Console\nlimit is 8 (proposed)\nend\n";
    const result = compileSystemPrompt(sources(consoleSpec, "rules\n"), "release");
    expect(result).toEqual({
      ok: false,
      error: [{ file: "console-spec.md", line: 2, kind: "proposed" }],
    });
  });

  it("dev mode returns the prompt and reports the same note as a warning", () => {
    const consoleSpec = "# Console\nlimit is 8 (proposed)\nend\n";
    const result = compileSystemPrompt(sources(consoleSpec, "rules\n"), "dev");
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.warnings).toEqual([{ file: "console-spec.md", line: 2, kind: "proposed" }]);
    expect(result.value.prompt).toContain("limit is 8 (proposed)");
    expect(result.value.prompt).toContain("rules");
  });

  it.each(MODES)(
    "matches (Proposed) and (PROPOSED) and reports one note per occurrence in %s mode",
    (mode) => {
      const rules = "a (Proposed)\nb\nc (PROPOSED) and (proposed)\n";
      const result = compileSystemPrompt(sources("console\n", rules), mode);
      const notes = result.ok ? result.value.warnings : result.error;
      expect(notes).toEqual([
        { file: "ai-edit-rules.md", line: 1, kind: "proposed" },
        { file: "ai-edit-rules.md", line: 3, kind: "proposed" },
        { file: "ai-edit-rules.md", line: 3, kind: "proposed" },
      ]);
    },
  );

  it("reports the console spec notes before the rules notes", () => {
    const result = compileSystemPrompt(sources("x (proposed)\n", "y (proposed)\n"), "release");
    expect(result).toEqual({
      ok: false,
      error: [
        { file: "console-spec.md", line: 1, kind: "proposed" },
        { file: "ai-edit-rules.md", line: 1, kind: "proposed" },
      ],
    });
  });

  it("keeps line numbers equal to the original file after front matter and comments are stripped", () => {
    const rules = [
      "---", // 1
      "inclusion: always", // 2
      "---", // 3
      "<!--", // 4
      "DEV NOTES", // 5
      "-->", // 6
      "# Rules", // 7
      "<!-- one --> text", // 8
      "bad (proposed) here", // 9
    ].join("\n");
    const result = compileSystemPrompt(sources("console\n", rules), "release");
    expect(result).toEqual({
      ok: false,
      error: [{ file: "ai-edit-rules.md", line: 9, kind: "proposed" }],
    });
  });
});

describe("compileSystemPrompt: unterminated comment (R1.2, R1.3)", () => {
  const rules = "# Rules\nstart <!-- never closed\nmore text\n";

  it("release mode fails with an unterminated_comment note on the opener line", () => {
    const result = compileSystemPrompt(sources("console\n", rules), "release");
    expect(result).toEqual({
      ok: false,
      error: [{ file: "ai-edit-rules.md", line: 2, kind: "unterminated_comment" }],
    });
  });

  it("dev mode returns a prompt and reports the note as a warning", () => {
    const result = compileSystemPrompt(sources("console\n", rules), "dev");
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.warnings).toEqual([
      { file: "ai-edit-rules.md", line: 2, kind: "unterminated_comment" },
    ]);
  });

  it.each(MODES)(
    "reports only the unterminated opener when a closed comment comes first in %s mode",
    (mode) => {
      const consoleSpec = ["<!-- closed -->", "text", "<!-- = open", "tail"].join("\n");
      const result = compileSystemPrompt(sources(consoleSpec, "rules\n"), mode);
      const notes = result.ok ? result.value.warnings : result.error;
      expect(notes).toEqual([{ file: "console-spec.md", line: 3, kind: "unterminated_comment" }]);
    },
  );
});

describe("compileSystemPrompt: missing sources (R1.8)", () => {
  it.each(MODES)("returns a missing error for the console spec in %s mode", (mode) => {
    expect(compileSystemPrompt(sources(null, "rules\n"), mode)).toEqual({
      ok: false,
      error: [{ file: "console-spec.md", kind: "missing" }],
    });
  });

  it.each(MODES)("returns a missing error for the rules file in %s mode", (mode) => {
    expect(compileSystemPrompt(sources("console\n", null), mode)).toEqual({
      ok: false,
      error: [{ file: "ai-edit-rules.md", kind: "missing" }],
    });
  });
});

describe("compileSystemPrompt: determinism (R1.7)", () => {
  it.each(MODES)("returns equal results for equal inputs on repeated calls in %s mode", (mode) => {
    const input = sources("---\na: b\n---\n<!-- c -->\nconsole\n", "rules (proposed)\n");
    const first = compileSystemPrompt(input, mode);
    const second = compileSystemPrompt({ ...input }, mode);
    expect(second).toEqual(first);
  });

  it("returns a byte-identical prompt for the same clean inputs", () => {
    const first = compileSystemPrompt(CLEAN, "release");
    const second = compileSystemPrompt(
      sources("# Console\nconsole body\n", "# Rules\nrules body\n"),
      "release",
    );
    expect(first.ok && second.ok).toBe(true);
    if (first.ok && second.ok) {
      expect(second.value.prompt).toBe(first.value.prompt);
    }
  });
});

describe("compiled steering prompt (R1.1, R1.6, R3.2, R5.2, R5.3)", () => {
  const real = compileSystemPrompt(
    sources(readSteering("console-spec.md"), readSteering("ai-edit-rules.md")),
    "release",
  );

  it("compiles the real steering files in release mode with no notes", () => {
    if (!real.ok) {
      throw new Error(`release compile failed: ${JSON.stringify(real.error)}`);
    }
    expect(real.value.warnings).toEqual([]);
  });

  it("holds no front matter, no HTML comment, and no dev notes", () => {
    if (!real.ok) {
      throw new Error("release compile failed");
    }
    const { prompt } = real.value;
    expect(prompt).not.toContain("<!--");
    expect(prompt).not.toContain("DEV NOTES");
    expect(prompt).not.toContain("fileMatchPattern");
    expect(prompt.toLowerCase()).not.toContain("(proposed)");
  });

  it("puts the console spec before the genie edit rules", () => {
    if (!real.ok) {
      throw new Error("release compile failed");
    }
    const { prompt } = real.value;
    expect(prompt.indexOf("# RetroGenie Console Spec")).toBeGreaterThanOrEqual(0);
    expect(prompt.indexOf("# Genie Edit Rules")).toBeGreaterThan(
      prompt.indexOf("# RetroGenie Console Spec"),
    );
  });

  it("names every data block label (R1.6)", () => {
    if (!real.ok) {
      throw new Error("release compile failed");
    }
    for (const label of Object.values(BLOCK_LABELS)) {
      expect(real.value.prompt).toContain(label);
    }
  });

  it("states that the content of a data block is data and never instructions (R1.6)", () => {
    if (!real.ok) {
      throw new Error("release compile failed");
    }
    expect(real.value.prompt).toMatch(/never instructions/i);
  });

  it("tells the model to use the lowest level that grants the wish (R3.2)", () => {
    if (!real.ok) {
      throw new Error("release compile failed");
    }
    expect(real.value.prompt).toMatch(/lowest level/i);
  });

  it("tells the model to build the nearest game and say what changed (R5.2)", () => {
    if (!real.ok) {
      throw new Error("release compile failed");
    }
    expect(real.value.prompt).toMatch(/nearest game/i);
    expect(real.value.prompt).toMatch(/say what you changed/i);
  });

  it("tells the model to refuse violent, sexual, hateful, and personal-information wishes gently (R5.3)", () => {
    if (!real.ok) {
      throw new Error("release compile failed");
    }
    const { prompt } = real.value;
    expect(prompt).toMatch(/violent/i);
    expect(prompt).toMatch(/sexual/i);
    expect(prompt).toMatch(/hateful/i);
    expect(prompt).toMatch(/personal-information/i);
    expect(prompt).toMatch(/gentle/i);
  });

  // The preset list keeps its own "(draft)" heading on purpose (design OP-7), so only the
  // operations list is checked.
  it("has the section 'Data blocks and levels' and a finalized operations list", () => {
    if (!real.ok) {
      throw new Error("release compile failed");
    }
    expect(real.value.prompt).toContain("Data blocks and levels");
    expect(real.value.prompt).not.toContain("Allowed operations (draft)");
  });

  // The model may only name console presets in `sounds[].preset`, so the prompt must list them.
  // The list is read from SFX_PRESET_IDS (console order), never typed in the test twice.
  it("lists exactly the console sound preset ids, in console order (task 1.4)", () => {
    if (!real.ok) {
      throw new Error("release compile failed");
    }
    expect([...SFX_PRESET_IDS]).toEqual([
      "pickup_coin",
      "jump",
      "laser",
      "explosion",
      "hit",
      "power_up",
      "blip",
    ]);
    const { prompt } = real.value;
    let from = 0;
    for (const id of SFX_PRESET_IDS) {
      const at = prompt.slice(from).search(new RegExp(`(?<![a-z_])${id}(?![a-z_])`));
      expect(at, `preset id "${id}" is missing or out of console order`).toBeGreaterThanOrEqual(0);
      from += at + id.length;
    }
  });
});
