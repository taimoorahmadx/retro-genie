import { SFX_PRESET_IDS } from "@retrogenie/schema";
import type { Result } from "./types";

// Compiles the two steering files into the genie system prompt (design C1, R1.1 to R1.3, R1.7, R1.8).
// Pure: the output depends only on the two strings and the mode. The build script does the file reads.

export type BuildMode = "dev" | "release";
export type SourceFile = "console-spec.md" | "ai-edit-rules.md";

// null means the script could not read the file.
export interface PromptSources {
  readonly consoleSpec: string | null;
  readonly aiEditRules: string | null;
}

// Line numbers refer to the original file, not the stripped text.
export interface SourceNote {
  readonly file: SourceFile;
  readonly line: number;
  readonly kind: "proposed" | "unterminated_comment";
}

export interface MissingSource {
  readonly file: SourceFile;
  readonly kind: "missing";
}

export type PromptResult = Result<
  { readonly prompt: string; readonly warnings: readonly SourceNote[] },
  readonly (SourceNote | MissingSource)[]
>;

// Only a leading block counts as front matter, so the pattern is anchored to the start.
const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---(?=\r?\n|$)/;
const CLOSED_COMMENT = /<!--[\s\S]*?-->/g;
const PROPOSED = /\(proposed\)/gi;
const OPENER = /<!--/g;

// Each removed region keeps its newlines, so the line numbers of the stripped text match the file.
const keepLines = (removed: string): string => "\n".repeat(removed.split("\n").length - 1);

const lineNotes = (
  file: SourceFile,
  text: string,
  pattern: RegExp,
  kind: SourceNote["kind"],
): SourceNote[] => {
  const notes: SourceNote[] = [];
  text.split("\n").forEach((line, index) => {
    const count = [...line.matchAll(pattern)].length;
    for (let i = 0; i < count; i += 1) {
      notes.push({ file, line: index + 1, kind });
    }
  });
  return notes;
};

const cleanSource = (
  file: SourceFile,
  source: string,
): { readonly body: string; readonly notes: SourceNote[] } => {
  const stripped = source.replace(FRONT_MATTER, keepLines).replace(CLOSED_COMMENT, keepLines);
  // A closed comment was removed above, so any opener left here has no closing text after it.
  const notes = [
    ...lineNotes(file, stripped, PROPOSED, "proposed"),
    ...lineNotes(file, stripped, OPENER, "unterminated_comment"),
  ].sort((a, b) => a.line - b.line);
  return { body: stripped.trim(), notes };
};

export function compileSystemPrompt(sources: PromptSources, mode: BuildMode): PromptResult {
  const parts: readonly [SourceFile, string | null][] = [
    ["console-spec.md", sources.consoleSpec],
    ["ai-edit-rules.md", sources.aiEditRules],
  ];
  const missing: MissingSource[] = [];
  const bodies: string[] = [];
  const notes: SourceNote[] = [];

  for (const [file, source] of parts) {
    if (source === null) {
      missing.push({ file, kind: "missing" });
      continue;
    }
    const cleaned = cleanSource(file, source);
    bodies.push(cleaned.body);
    notes.push(...cleaned.notes);
  }

  if (missing.length > 0) {
    return { ok: false, error: missing };
  }
  if (mode === "release" && notes.length > 0) {
    return { ok: false, error: notes };
  }
  // The genie may only name console presets, so the list comes from the schema, never from a copy
  // typed into the steering text. Console order keeps the prompt stable.
  bodies.push(`Sound preset ids for sounds[].preset, in this order: ${SFX_PRESET_IDS.join(", ")}.`);
  return { ok: true, value: { prompt: bodies.join("\n\n"), warnings: notes } };
}
