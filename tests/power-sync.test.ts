// Spec dev-kit, task 5.2 (R11.5): the bundled sprite-artist skill is a byte copy of the source skill.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourceDir = resolve(repoRoot, ".kiro/skills/sprite-artist");
const bundledDir = resolve(repoRoot, "powers/retrogenie-dev-kit/skills/sprite-artist");

/** Relative file paths under `dir`, sorted, with forward slashes. */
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

describe("Power sprite-artist sync (task 5.2)", () => {
  it("has the same file set as .kiro/skills/sprite-artist", () => {
    const source = listFiles(sourceDir);
    const bundled = listFiles(bundledDir);
    const missing = source.filter((file) => !bundled.includes(file));
    const extra = bundled.filter((file) => !source.includes(file));
    expect({ missing, extra }, "file set differs from .kiro/skills/sprite-artist").toEqual({
      missing: [],
      extra: [],
    });
    expect(source.length).toBeGreaterThanOrEqual(2);
  });

  it("has identical bytes in every file, and names the first file that differs", () => {
    const firstDifferent = listFiles(sourceDir).find((file) => {
      const a = readFileSync(join(sourceDir, file));
      const b = readFileSync(join(bundledDir, file));
      return !a.equals(b);
    });
    expect(firstDifferent, `first differing file: ${firstDifferent}`).toBeUndefined();
  });
});
