// Verify_Core: orchestrates static checks (typecheck, lint) and isolated child execution checks
// for one code cartridge. Spec: dev-kit, task 4.9; design "Verify_Core".
import { existsSync, lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { cartridgePath, parseSlug, repoRoot } from "../paths";
import { runChild } from "./run-child";
import { type BugClass, runLint, runTypecheck, type StaticCheckResult } from "./static-checks";
import type { CheckResult, Failure, VerifyResult } from "./types";

export type { CheckName, CheckResult, Failure, VerifyResult } from "./types";

const DEFAULT_TIMEOUT_MS = 30_000;

export interface VerifyOptions {
  readonly timeoutMs?: number;
  readonly static?: boolean;
  readonly cartridgesDir?: string;
  readonly lintConfigPath?: string;
  readonly seed?: number;
  readonly log?: string;
  readonly cwd?: string;
}

const STATIC_HINTS: Record<BugClass, string> = {
  state_mutation: "A step must not write to its input state. Build and return a new state object.",
  random: "Use the seeded PRNG kept in the state (rngNext), never Math.random or crypto.",
  wall_clock: "Use the frame count kept in the state, never the clock.",
  unstable_render: "render must depend only on its state argument.",
  float_math: "Use integer math instead of floating-point Math functions or **.",
  nondeterminism_unknown: "Keep all simulation state deterministic.",
};

function resolveSlugDir(slug: string, cartridgesDir?: string, cwd?: string): string {
  const safeSlug = parseSlug(slug);
  if (cartridgesDir === undefined) {
    return cartridgePath(safeSlug, cwd ?? repoRoot());
  }
  const base = path.resolve(cartridgesDir);
  const target = path.resolve(base, safeSlug);
  const rel = path.relative(base, target);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Cartridge path escapes cartridges directory: "${safeSlug}".`);
  }
  const stat = lstatSync(target, { throwIfNoEntry: false });
  if (stat) {
    const baseReal = existsSync(base) ? realpathSync(base) : base;
    const targetReal = realpathSync(target);
    const realRel = path.relative(baseReal, targetReal);
    if (realRel === "" || realRel.startsWith("..") || path.isAbsolute(realRel)) {
      throw new Error(`Cartridge path escapes cartridges directory via symlink: "${safeSlug}".`);
    }
  }
  return target;
}

function toStaticCheckResult(
  name: "typecheck" | "lint",
  res: StaticCheckResult,
  ms: number,
  defaultHint: string,
): CheckResult {
  const failures: Failure[] = res.failures.map((f) => ({
    bugClass: f.bugClass,
    frame: null,
    location: `${f.file}:${f.line}`,
    detail: f.message,
    hint: f.bugClass ? STATIC_HINTS[f.bugClass] : defaultHint,
  }));
  return {
    name,
    status: res.ok && failures.length === 0 ? "pass" : "fail",
    failures,
    ms,
  };
}

/** Verifies one code cartridge end-to-end and returns a structured VerifyResult. */
export async function verifyCartridge(
  slug: string,
  options: VerifyOptions = {},
): Promise<VerifyResult> {
  const startedAll = performance.now();
  const cwd = options.cwd ?? repoRoot();
  const slugDir = resolveSlugDir(slug, options.cartridgesDir, cwd);
  const runStatic = options.static !== false;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  const checks: CheckResult[] = [];

  if (!runStatic) {
    checks.push({ name: "typecheck", status: "skipped", failures: [], ms: 0 });
    checks.push({ name: "lint", status: "skipped", failures: [], ms: 0 });
  } else {
    const t0 = performance.now();
    const tc = await runTypecheck(slugDir, { cwd });
    checks.push(
      toStaticCheckResult(
        "typecheck",
        tc,
        performance.now() - t0,
        "Fix the TypeScript error in the cartridge.",
      ),
    );

    const t1 = performance.now();
    const lint = await runLint(slugDir, {
      cwd,
      ...(options.lintConfigPath !== undefined ? { configPath: options.lintConfigPath } : {}),
    });
    checks.push(
      toStaticCheckResult(
        "lint",
        lint,
        performance.now() - t1,
        "Fix the Biome lint error in the cartridge.",
      ),
    );
  }

  const exec = await runChild({
    slugDir,
    timeoutMs,
    ...(options.seed !== undefined ? { seed: options.seed } : {}),
    ...(options.log !== undefined ? { log: options.log } : {}),
  });
  checks.push(...exec.checks);

  const ok = checks.every((check) => check.status === "pass" || check.status === "skipped");
  return {
    slug,
    ok,
    checks,
    framesRun: exec.framesRun,
    logsRun: exec.logsRun,
    totalMs: performance.now() - startedAll,
  };
}
