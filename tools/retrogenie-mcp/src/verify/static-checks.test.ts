import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  classifyLintDiagnostic,
  runLint,
  runTypecheck,
  writeFixturesBiomeConfig,
} from "./static-checks";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("../../../..", import.meta.url)));
const FIXTURES_DIR = path.join(REPO_ROOT, "tools", "retrogenie-mcp", "lint-fixtures", "cartridges");

interface LintFixtureCase {
  readonly name: string;
  readonly code: string;
  readonly expectedBugClass: "wall_clock" | "random" | "float_math";
}

const LINT_FIXTURE_CASES: readonly LintFixtureCase[] = [
  { name: "date", code: "export const t = Date.now();\n", expectedBugClass: "wall_clock" },
  {
    name: "performance",
    code: "export const t = performance.now();\n",
    expectedBugClass: "wall_clock",
  },
  {
    name: "set-timeout",
    code: "export const id = setTimeout(() => {}, 10);\n",
    expectedBugClass: "wall_clock",
  },
  {
    name: "set-interval",
    code: "export const id = setInterval(() => {}, 10);\n",
    expectedBugClass: "wall_clock",
  },
  {
    name: "raf",
    code: "export const id = requestAnimationFrame(() => {});\n",
    expectedBugClass: "wall_clock",
  },
  {
    name: "crypto",
    code: "export const n = crypto.randomUUID();\n",
    expectedBugClass: "random",
  },
  {
    name: "math-random",
    code: "export const r = Math.random();\n",
    expectedBugClass: "random",
  },
  {
    name: "math-sin",
    code: "export const s = Math.sin(1);\n",
    expectedBugClass: "float_math",
  },
  {
    name: "exponent",
    code: "export const p = 2 ** 3;\n",
    expectedBugClass: "float_math",
  },
];

describe("static-checks", () => {
  let configPath: string;
  const tempDirs: string[] = [];

  beforeAll(() => {
    configPath = writeFixturesBiomeConfig(REPO_ROOT);
    mkdirSync(FIXTURES_DIR, { recursive: true });
    for (const item of LINT_FIXTURE_CASES) {
      const dir = path.join(FIXTURES_DIR, item.name);
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, "index.ts"), item.code, "utf8");
    }
  });

  afterAll(() => {
    rmSync(FIXTURES_DIR, { recursive: true, force: true });
    for (const dir of tempDirs) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("writes a valid git-ignored biome config derived from the root biome.json", () => {
    const raw = JSON.parse(readFileSync(configPath, "utf8")) as {
      overrides: Array<{ includes?: string[]; plugins?: string[] }>;
    };
    expect(Array.isArray(raw.overrides)).toBe(true);
    const hasPlugin = raw.overrides.some((ov) =>
      ov.plugins?.some((p) => p.endsWith("biome-plugins/determinism.grit")),
    );
    expect(hasPlugin).toBe(true);
  });

  it.each(LINT_FIXTURE_CASES)(
    "flags $name as $expectedBugClass via Biome lint",
    async ({ name, expectedBugClass }) => {
      const target = path.join(FIXTURES_DIR, name, "index.ts");
      const res = await runLint(target, { configPath, cwd: REPO_ROOT });
      expect(res.ok).toBe(false);
      expect(res.timedOut).toBe(false);
      expect(res.failures.some((f) => f.bugClass === expectedBugClass)).toBe(true);
    },
  );

  it("maps non-determinism lint rules to null bugClass", () => {
    expect(classifyLintDiagnostic("lint/suspicious/noExplicitAny", "no any", "any")).toBeNull();
  });

  it("passes runLint and runTypecheck on cartridges/hello-ghost", async () => {
    const cartDir = path.join(REPO_ROOT, "cartridges", "hello-ghost");
    const lintRes = await runLint(cartDir, { cwd: REPO_ROOT });
    expect(lintRes.ok).toBe(true);
    expect(lintRes.failures).toEqual([]);

    const tscRes = await runTypecheck(cartDir, { cwd: REPO_ROOT });
    expect(tscRes.ok).toBe(true);
    expect(tscRes.failures).toEqual([]);
  });

  it("reports file:line diagnostics when typecheck fails and kills a hung tsc child", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "rg-tsc-"));
    tempDirs.push(dir);
    writeFileSync(
      path.join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { target: "ES2022", module: "ESNext", strict: true, noEmit: true },
        include: ["./index.ts"],
      }),
    );
    writeFileSync(path.join(dir, "index.ts"), "const n: number = 'oops';\n");

    const failRes = await runTypecheck(dir, { cwd: REPO_ROOT });
    expect(failRes.ok).toBe(false);
    expect(failRes.timedOut).toBe(false);
    expect(failRes.failures.length).toBeGreaterThan(0);
    expect(failRes.failures[0]?.line).toBe(1);

    const fakeTsc = path.join(dir, "fake-tsc.sh");
    writeFileSync(fakeTsc, "#!/bin/sh\nsleep 10\n", "utf8");
    chmodSync(fakeTsc, 0o755);

    const timeoutRes = await runTypecheck(dir, {
      tscBin: fakeTsc,
      timeoutMs: 150,
      cwd: REPO_ROOT,
    });
    expect(timeoutRes.ok).toBe(false);
    expect(timeoutRes.timedOut).toBe(true);
  });
});

