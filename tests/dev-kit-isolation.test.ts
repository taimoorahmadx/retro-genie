// Spec: dev-kit, task 3.8. Isolation layers L1, L3, L4 (R1.1 to R1.5, R1.7, R5.6).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { encodeCartridge, toShareText } from "@retrogenie/cartridge";
import { describe, expect, it } from "vitest";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const SOURCE_EXTENSIONS = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const SKIPPED_DIRS = new Set(["node_modules", "dist", "coverage", ".worktrees", ".git", ".agents"]);

function listSources(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) {
        found.push(...listSources(path.join(dir, entry.name)));
      }
    } else if (SOURCE_EXTENSIONS.test(entry.name)) {
      found.push(path.join(dir, entry.name));
    }
  }
  return found;
}

// Reads the specifier of `import x from "..."`, `import "..."`, `export ... from "..."`, and `import("...")`.
const SPECIFIER_PATTERN = /(?:\bfrom\s*|\bimport\s*\(?\s*)(?:"([^"\n]+)"|'([^'\n]+)'|`([^`\n]+)`)/g;

function specifiersOf(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const found: string[] = [];
  for (const match of text.matchAll(SPECIFIER_PATTERN)) {
    found.push(match[1] ?? match[2] ?? match[3] ?? "");
  }
  return found;
}

const rel = (file: string): string => path.relative(rootDir, file).split(path.sep).join("/");

describe("dev kit isolation", () => {
  it("DK-ISO L4 the steering files console-spec.md and ai-edit-rules.md never mention the Dev Kit", () => {
    const banned = [
      "Dev Kit",
      "devkit",
      "code cartridge",
      "retrogenie-mcp",
      "Power",
      "cartridges/",
    ];
    for (const name of ["console-spec.md", "ai-edit-rules.md"]) {
      const text = readFileSync(path.join(rootDir, ".kiro", "steering", name), "utf8");
      for (const word of banned) {
        expect(text.includes(word), `${name} contains "${word}"`).toBe(false);
      }
    }
  });

  it("DK-ISO L3 the phone-app packages and the api never import devkit, cartridges/, or retrogenie-mcp", () => {
    const folders = [
      "packages/console/src",
      "packages/schema/src",
      "packages/engines/src",
      "packages/cartridge/src",
      "packages/genie/src",
      "apps/api/src",
    ];
    const offenders: string[] = [];
    let scanned = 0;
    for (const folder of folders) {
      for (const file of listSources(path.join(rootDir, folder))) {
        scanned += 1;
        for (const specifier of specifiersOf(file)) {
          if (
            specifier.startsWith("@retrogenie/devkit") ||
            specifier.includes("cartridges/") ||
            specifier.includes("retrogenie-mcp")
          ) {
            offenders.push(`${rel(file)} imports ${specifier}`);
          }
        }
      }
    }
    // A scan that finds no files would pass for the wrong reason.
    expect(scanned).toBeGreaterThan(50);
    expect(offenders).toEqual([]);
  });

  it("DK-ISO L3 only devkit, retrogenie-mcp, apps/web/src/dev, cartridges, and web test files import @retrogenie/devkit", () => {
    const allowed = (file: string): boolean =>
      file.startsWith("packages/devkit/") ||
      file.startsWith("tools/retrogenie-mcp/") ||
      file.startsWith("apps/web/src/dev/") ||
      file.startsWith("cartridges/") ||
      // Test files never reach the bundle (biome override from task 3.4); the build scan guards the output.
      /^apps\/web\/src\/.*\.test\.tsx?$/.test(file);
    const offenders: string[] = [];
    for (const folder of ["apps", "packages", "tools", "cartridges", "tests"]) {
      for (const file of listSources(path.join(rootDir, folder))) {
        const name = rel(file);
        if (specifiersOf(file).some((s) => s.startsWith("@retrogenie/devkit")) && !allowed(name)) {
          offenders.push(name);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("DK-ISO L1 encodeCartridge and toShareText never turn a code cartridge into share text", () => {
    const codeCartridge = {
      kind: "retrogenie.code_cartridge.v1",
      title: "Ghost",
      paletteId: "classic",
      simulation: { step: () => 0, render: () => 0 },
      initial: () => ({}),
    };
    // Today encodeCartridge returns an error result for anything that is not a recipe cartridge.
    const encoded = encodeCartridge(codeCartridge);
    expect(encoded.ok).toBe(false);
    // toShareText takes bytes. Given the object it either throws or returns no text at all.
    let outcome: "threw" | string;
    try {
      outcome = toShareText(codeCartridge as unknown as Uint8Array);
    } catch {
      outcome = "threw";
    }
    expect(outcome === "threw" || outcome === "").toBe(true);
  });
});
