import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { repoRoot as defaultRepoRoot } from "../paths";

export type BugClass =
  | "state_mutation"
  | "random"
  | "wall_clock"
  | "unstable_render"
  | "float_math"
  | "nondeterminism_unknown";

export interface StaticFailure {
  readonly file: string;
  readonly line: number;
  readonly message: string;
  readonly bugClass: BugClass | null;
}

export interface StaticCheckResult {
  readonly ok: boolean;
  readonly timedOut: boolean;
  readonly failures: readonly StaticFailure[];
}

export interface TypecheckOptions {
  readonly tscBin?: string;
  readonly timeoutMs?: number;
  readonly cwd?: string;
}

export interface LintOptions {
  readonly configPath?: string;
  readonly biomeBin?: string;
  readonly timeoutMs?: number;
  readonly cwd?: string;
}

interface SpawnOutcome {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly timedOut: boolean;
}

const DEFAULT_TIMEOUT_MS = 60_000;
const WALL_CLOCK_GLOBALS = [
  "Date",
  "performance",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
] as const;

function execChild(
  bin: string,
  args: readonly string[],
  cwd: string,
  timeoutMs: number,
): Promise<SpawnOutcome> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    const finish = (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr, timedOut });
    };

    child.on("close", (code) => finish(code));
    child.on("error", (err) => {
      stderr += err.message;
      finish(1);
    });
  });
}

/**
 * Generates `tools/retrogenie-mcp/lint-fixtures/.generated/biome.json` from the repo root
 * `biome.json`, adding fixture includes to cartridge overrides and fixing the grit plugin path.
 */
export function writeFixturesBiomeConfig(rootDir: string = defaultRepoRoot()): string {
  const rootConfigPath = path.join(rootDir, "biome.json");
  const generatedDir = path.join(rootDir, "tools", "retrogenie-mcp", "lint-fixtures", ".generated");
  const outPath = path.join(generatedDir, "biome.json");
  const pluginRel = path
    .relative(generatedDir, path.join(rootDir, "biome-plugins", "determinism.grit"))
    .split(path.sep)
    .join("/");

  const parsed = JSON.parse(readFileSync(rootConfigPath, "utf8")) as {
    files?: { includes?: string[] };
    overrides?: Array<{ includes?: string[]; plugins?: string[] }>;
  };

  if (Array.isArray(parsed.files?.includes)) {
    parsed.files.includes = parsed.files.includes.filter((inc) => inc !== "!**/lint-fixtures");
  }

  if (Array.isArray(parsed.overrides)) {
    for (const override of parsed.overrides) {
      if (Array.isArray(override.includes) && override.includes.includes("cartridges/**")) {
        for (const extra of [
          "../cartridges/**",
          "tools/retrogenie-mcp/lint-fixtures/cartridges/**",
        ]) {
          if (!override.includes.includes(extra)) {
            override.includes.push(extra);
          }
        }
      }
      if (Array.isArray(override.plugins)) {
        override.plugins = override.plugins.map((p) =>
          p.includes("determinism.grit") ? pluginRel : p,
        );
      }
    }
  }

  mkdirSync(generatedDir, { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
  return outPath;
}

/** Runs `tsc -p <tsconfig>` as a child process with a 60s default timeout. */
export async function runTypecheck(
  targetDirOrTsconfig: string,
  opts: TypecheckOptions = {},
): Promise<StaticCheckResult> {
  const cwd = opts.cwd ?? defaultRepoRoot();
  const tscBin = opts.tscBin ?? path.join(cwd, "node_modules", ".bin", "tsc");
  const tsconfigPath = targetDirOrTsconfig.endsWith(".json")
    ? targetDirOrTsconfig
    : path.join(targetDirOrTsconfig, "tsconfig.json");
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const outcome = await execChild(tscBin, ["-p", tsconfigPath, "--noEmit"], cwd, timeoutMs);
  if (outcome.timedOut) {
    return {
      ok: false,
      timedOut: true,
      failures: [
        {
          file: tsconfigPath,
          line: 1,
          message: `tsc timed out after ${timeoutMs}ms`,
          bugClass: null,
        },
      ],
    };
  }

  const failures: StaticFailure[] = [];
  const diagRe = /^(.+)\((\d+),\d+\):\s*(?:error|warning)\s+TS\d+:\s*(.+)$/;
  for (const line of `${outcome.stdout}\n${outcome.stderr}`.split(/\r?\n/)) {
    const match = diagRe.exec(line.trim());
    if (match) {
      failures.push({
        file: match[1] ?? tsconfigPath,
        line: Number.parseInt(match[2] ?? "1", 10),
        message: match[3] ?? line.trim(),
        bugClass: null,
      });
    }
  }

  if (outcome.code !== 0 && failures.length === 0) {
    failures.push({
      file: tsconfigPath,
      line: 1,
      message: outcome.stderr.trim() || outcome.stdout.trim() || "tsc failed",
      bugClass: null,
    });
  }

  return {
    ok: outcome.code === 0 && failures.length === 0,
    timedOut: false,
    failures,
  };
}

/** Maps a Biome lint diagnostic category, message, and source span to a `BugClass` or `null`. */
export function classifyLintDiagnostic(
  category: string,
  description: string,
  sourceSpanText: string,
): BugClass | null {
  if (category === "plugin" || category.includes("plugin")) {
    return sourceSpanText.includes("Math.random") ? "random" : "float_math";
  }

  if (category.includes("noRestrictedGlobals")) {
    const token = sourceSpanText.trim();
    if (
      WALL_CLOCK_GLOBALS.some(
        (name) => token === name || token.startsWith(`${name}.`) || description.includes(name),
      )
    ) {
      return "wall_clock";
    }
    if (token === "crypto" || token.startsWith("crypto.") || description.includes("crypto")) {
      return "random";
    }
  }

  return null;
}

interface BiomeLocationPos {
  readonly line: number;
  readonly column: number;
}

interface BiomeDiagnostic {
  readonly category?: string;
  readonly message?: string;
  readonly description?: string;
  readonly location?: {
    readonly path?: string | { readonly file?: string };
    readonly start?: BiomeLocationPos;
    readonly end?: BiomeLocationPos;
  };
}

function readSpanText(
  cwd: string,
  filePath: string,
  start: BiomeLocationPos | undefined,
  end: BiomeLocationPos | undefined,
): string {
  if (!start || !end) return "";
  try {
    const abs = path.isAbsolute(filePath) ? filePath : path.resolve(cwd, filePath);
    const lines = readFileSync(abs, "utf8").split("\n");
    if (start.line === end.line) {
      const lineText = lines[start.line - 1] ?? "";
      return lineText.slice(Math.max(0, start.column - 1), Math.max(0, end.column - 1));
    }
    const first = (lines[start.line - 1] ?? "").slice(Math.max(0, start.column - 1));
    const middle = lines.slice(start.line, end.line - 1);
    const last = (lines[end.line - 1] ?? "").slice(0, Math.max(0, end.column - 1));
    return [first, ...middle, last].join("\n");
  } catch {
    return "";
  }
}

/** Runs `biome lint --reporter=json` as a child process and classifies diagnostics. */
export async function runLint(
  targetPath: string,
  opts: LintOptions = {},
): Promise<StaticCheckResult> {
  const cwd = opts.cwd ?? defaultRepoRoot();
  const biomeBin = opts.biomeBin ?? path.join(cwd, "node_modules", ".bin", "biome");
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  // `check` covers formatting too, so a verified cartridge also passes the repo gate.
  const args = ["check", "--reporter=json"];
  if (opts.configPath) {
    args.push("--config-path", opts.configPath);
  }
  args.push(targetPath);

  const outcome = await execChild(biomeBin, args, cwd, timeoutMs);
  if (outcome.timedOut) {
    return {
      ok: false,
      timedOut: true,
      failures: [
        {
          file: targetPath,
          line: 1,
          message: `biome lint timed out after ${timeoutMs}ms`,
          bugClass: null,
        },
      ],
    };
  }

  const jsonStart = outcome.stdout.indexOf("{");
  if (jsonStart < 0) {
    if (outcome.code === 0) {
      return { ok: true, timedOut: false, failures: [] };
    }
    return {
      ok: false,
      timedOut: false,
      failures: [
        {
          file: targetPath,
          line: 1,
          message: outcome.stderr.trim() || outcome.stdout.trim() || "biome lint failed",
          bugClass: null,
        },
      ],
    };
  }

  const parsed = JSON.parse(outcome.stdout.slice(jsonStart)) as {
    diagnostics?: BiomeDiagnostic[];
  };
  const failures: StaticFailure[] = (parsed.diagnostics ?? []).map((diag) => {
    const rawPath = diag.location?.path;
    const file = typeof rawPath === "string" ? rawPath : (rawPath?.file ?? targetPath);
    const start = diag.location?.start;
    const end = diag.location?.end;
    const text = readSpanText(cwd, file, start, end);
    const category = diag.category ?? "";
    const description = diag.message ?? diag.description ?? "";
    return {
      file,
      line: start?.line ?? 1,
      message: description || category || "biome diagnostic",
      bugClass: classifyLintDiagnostic(category, description, text),
    };
  });

  return {
    ok: outcome.code === 0 && failures.length === 0,
    timedOut: false,
    failures,
  };
}
