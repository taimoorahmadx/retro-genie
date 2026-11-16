// Task 1.3: the determinism guard self-test must cover packages/engines. These tests pin the
// wiring (fixture markers, self-test config, biome override, root script) and run the real
// self-test script, which fails if Biome stops reporting any marked line.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const fixtureDir = join(root, "packages", "engines", "lint-fixtures");
const fixturePath = join(fixtureDir, "determinism-bad.ts");
const selftestConfigPath = join(fixtureDir, "biome.selftest.json");
const scriptPath = join(fixtureDir, "guard-selftest.mjs");

type Rule = "noRestrictedGlobals" | "determinism";

// Each banned item the task lists, the rule that must be named on its marker, and how to
// recognise the item on a fixture line.
const bannedItems: ReadonlyArray<{ name: string; rule: Rule; pattern: RegExp }> = [
  { name: "Date", rule: "noRestrictedGlobals", pattern: /\bDate\b/ },
  { name: "performance", rule: "noRestrictedGlobals", pattern: /\bperformance\b/ },
  { name: "setTimeout", rule: "noRestrictedGlobals", pattern: /\bsetTimeout\b/ },
  { name: "crypto", rule: "noRestrictedGlobals", pattern: /\bcrypto\b/ },
  { name: "Math.random", rule: "determinism", pattern: /\bMath\.random\b/ },
  { name: "Math.sin", rule: "determinism", pattern: /\bMath\.sin\b/ },
  { name: "Math.cos", rule: "determinism", pattern: /\bMath\.cos\b/ },
  { name: "Math.pow", rule: "determinism", pattern: /\bMath\.pow\b/ },
  { name: "Math.exp", rule: "determinism", pattern: /\bMath\.exp\b/ },
  { name: "**", rule: "determinism", pattern: /\s\*\*\s/ },
];

function markedLines(): Array<{ line: number; code: string; rule: string }> {
  const result: Array<{ line: number; code: string; rule: string }> = [];
  readFileSync(fixturePath, "utf8")
    .split("\n")
    .forEach((text, index) => {
      const match = /^(.*?)\/\/ expect: (\w+)\s*$/.exec(text);
      if (match) {
        result.push({ line: index + 1, code: match[1] ?? "", rule: match[2] ?? "" });
      }
    });
  return result;
}

describe("determinism guard self-test for packages/engines (task 1.3)", () => {
  describe("lint-fixtures files exist", () => {
    it("has determinism-bad.ts, biome.selftest.json and guard-selftest.mjs", () => {
      expect(existsSync(fixturePath)).toBe(true);
      expect(existsSync(selftestConfigPath)).toBe(true);
      expect(existsSync(scriptPath)).toBe(true);
    });
  });

  describe("determinism-bad.ts markers", () => {
    it("only uses the two known marker rules", () => {
      const lines = markedLines();
      expect(lines.length).toBeGreaterThan(0);
      for (const { rule } of lines) {
        expect(["noRestrictedGlobals", "determinism"]).toContain(rule);
      }
    });

    for (const { name, rule, pattern } of bannedItems) {
      it(`has an // expect: ${rule} marker on a line that uses ${name}`, () => {
        const hits = markedLines().filter((m) => pattern.test(m.code));
        expect(hits.length).toBeGreaterThanOrEqual(1);
        for (const hit of hits) {
          expect(hit.rule).toBe(rule);
        }
      });
    }

    it("puts one banned item on each marked line", () => {
      for (const { line, code } of markedLines()) {
        const matched = bannedItems.filter((item) => item.pattern.test(code));
        expect(matched.length, `line ${line}: ${code.trim()}`).toBeLessThanOrEqual(1);
      }
    });
  });

  describe("biome.selftest.json", () => {
    it("extends the root biome.json", () => {
      const config = JSON.parse(readFileSync(selftestConfigPath, "utf8")) as {
        extends?: string[];
      };
      expect(config.extends).toEqual(["../../../biome.json"]);
    });
  });

  describe("guard-selftest.mjs", () => {
    it("lints the engines fixture with the engines self-test config", () => {
      const source = readFileSync(scriptPath, "utf8");
      expect(source).toContain("determinism-bad.ts");
      expect(source).toContain("biome.selftest.json");
      expect(source).toContain("// expect:");
    });

    it("exits 0 and reports every marker when the guard fires", () => {
      const output = execFileSync(process.execPath, [scriptPath], {
        cwd: root,
        encoding: "utf8",
      });
      const count = markedLines().length;
      expect(output).toContain("passed");
      expect(output).toContain(`${count} of ${count}`);
    }, 60_000);
  });

  describe("root wiring", () => {
    it("adds packages/engines/lint-fixtures/** to the determinism override in biome.json", () => {
      const biome = JSON.parse(readFileSync(join(root, "biome.json"), "utf8")) as {
        overrides: Array<{ includes?: string[]; plugins?: string[] }>;
      };
      const override = biome.overrides.find(
        (o) =>
          (o.plugins ?? []).some((p) => p.endsWith("determinism.grit")) &&
          (o.includes ?? []).includes("packages/engines/src/**"),
      );
      expect(override).toBeDefined();
      expect(override?.includes).toContain("packages/engines/lint-fixtures/**");
    });

    it("keeps lint-fixtures out of the normal lint run", () => {
      const biome = JSON.parse(readFileSync(join(root, "biome.json"), "utf8")) as {
        files: { includes: string[] };
      };
      expect(biome.files.includes).toContain("!**/lint-fixtures");
    });

    it("adds the lint:guard-selftest:engines script to the root package.json", () => {
      const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
        scripts: Record<string, string>;
      };
      expect(pkg.scripts["lint:guard-selftest:engines"]).toBe(
        "node packages/engines/lint-fixtures/guard-selftest.mjs",
      );
      expect(pkg.scripts["lint:guard-selftest"]).toBe(
        "node packages/console/lint-fixtures/guard-selftest.mjs",
      );
    });
  });
});
