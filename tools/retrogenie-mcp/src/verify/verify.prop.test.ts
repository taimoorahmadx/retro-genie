import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import fc from "fast-check";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { repoRoot } from "../paths";
import { verifyCartridge } from "./core";
import { writeFixturesBiomeConfig } from "./static-checks";
import type { BugClass, CheckName, VerifyResult } from "./types";

// DK-P2 (spec dev-kit, task 4.10, D-119 trim): one injection form per Bug_Class, inserted into a
// clean base cartridge at two sites (inside `step`, inside a helper that `step` calls).
//
// The base cartridge is generated here, not committed under lint-fixtures/cartridges, because the
// static-checks test deletes that whole folder when it finishes. Each run writes its own uniquely
// named folder and removes it afterward.

const FIXTURES_DIR = path.join(
  repoRoot(),
  "tools",
  "retrogenie-mcp",
  "lint-fixtures",
  "cartridges",
);
const DESIGN_PATH = path.join(repoRoot(), ".kiro", "specs", "dev-kit", "design.md");

const ALL_BUG_CLASSES: readonly BugClass[] = [
  "state_mutation",
  "random",
  "wall_clock",
  "unstable_render",
  "float_math",
  "nondeterminism_unknown",
];

type Site = "step" | "helper";

interface Injection {
  readonly id: string;
  readonly bugClass: BugClass;
  /** Module-level code. */
  readonly prelude?: string;
  /** Statements placed in `step` or in the helper; they may assign to the local `probe`. */
  readonly snippet: string;
  /** Statements appended to `render` (only the render forms use this). */
  readonly renderBody?: string;
  /** The only checks allowed to report `bugClass` for this form (R8.5). */
  readonly caughtBy: readonly CheckName[];
  /** Text that must appear in the "Caught by" cell of this form's row in design.md. */
  readonly designText: string;
  /** Only the lint sees `**`, so F10 is the one live form that needs the static checks. */
  readonly static: boolean;
}

const EXECUTION_CHECKS: readonly CheckName[] = ["contract", "frozen_step", "random_logs"];

const LIVE_FORMS: readonly Injection[] = [
  {
    id: "F3",
    bugClass: "random",
    snippet: 'probe = Math["random"]() >= 0 ? 0 : 1;',
    caughtBy: EXECUTION_CHECKS,
    designText: "runtime guard only",
    static: false,
  },
  {
    id: "F5",
    bugClass: "wall_clock",
    snippet: "probe = Date.now() >= 0 ? 0 : 1;",
    caughtBy: EXECUTION_CHECKS,
    designText: "lint, runtime guard",
    static: false,
  },
  {
    id: "F10",
    bugClass: "float_math",
    snippet: "probe = (state.x ** 2) & 0;",
    caughtBy: ["lint"],
    designText: "lint only",
    static: true,
  },
  {
    // The base hash leaves player.y out, so the contract check cannot see this write.
    id: "F12",
    bugClass: "state_mutation",
    snippet: "state.player.y += 1;",
    caughtBy: ["frozen_step", "random_logs"],
    designText: "frozen step only",
    static: false,
  },
  {
    id: "F16",
    bugClass: "unstable_render",
    prelude: "let renderTick = 0;",
    snippet: "renderTick += 1;",
    renderBody: "fb[1000 + (renderTick % 4093)] = 2;",
    caughtBy: ["contract", "random_logs"],
    designText: "render-replay compare",
    static: false,
  },
  {
    id: "F17",
    bugClass: "nondeterminism_unknown",
    prelude: "let calls = 0;",
    snippet: "probe = calls & 127; calls += 1;",
    caughtBy: ["contract", "random_logs"],
    designText: "two-run hash",
    static: false,
  },
];

interface SourceParts {
  readonly prelude?: string;
  readonly stepSnippet?: string;
  readonly helperSnippet?: string;
  readonly renderBody?: string;
}

/** The clean base: a nested player object, a Uint8Array, and a Set; `hash` leaves player.y out. */
function buildSource(parts: SourceParts = {}): string {
  return `import { createFramebuffer, type Framebuffer, hashWords, type StepResult, toSimMask } from "@retrogenie/console";
import { defineCartridge } from "@retrogenie/devkit";
${parts.prelude ?? ""}
interface BaseState {
  x: number;
  frame: number;
  seed: number;
  player: { y: number };
  flags: Uint8Array;
  seen: Set<number>;
}
function initial(seed: number): BaseState {
  return { x: 0, frame: 0, seed: seed >>> 0, player: { y: 0 }, flags: new Uint8Array(4), seen: new Set<number>() };
}
function helper(state: BaseState): number {
  let probe = 0;
  ${parts.helperSnippet ?? ""}
  return probe;
}
function step(state: BaseState, input: number): StepResult<BaseState> {
  const buttons = toSimMask(input);
  let probe = 0;
  ${parts.stepSnippet ?? ""}
  const bonus = helper(state) + probe;
  const flags = new Uint8Array(state.flags);
  flags[state.frame & 3] = buttons & 1;
  const seen = new Set(state.seen);
  seen.add(buttons);
  return {
    state: {
      x: (state.x + (buttons & 3) + bonus) & 127,
      frame: state.frame + 1,
      seed: state.seed,
      player: { y: state.player.y },
      flags,
      seen,
    },
    audio: [],
  };
}
function render(state: BaseState, target?: Framebuffer): Framebuffer {
  const fb = target ?? createFramebuffer();
  fb.fill(0);
  fb[state.x] = 3;
  ${parts.renderBody ?? ""}
  return fb;
}
// player.y is left out on purpose, so only the frozen step can see a write to it.
function hash(state: BaseState): number {
  return hashWords([state.x, state.frame, state.seed, state.seen.size, ...Array.from(state.flags)]);
}
export const cartridge = defineCartridge<BaseState>({
  title: "DK P2 BASE",
  paletteId: "haunted_purple",
  simulation: { step, render, hash },
  initial,
});
`;
}

function injectedSource(form: Injection, site: Site): string {
  return buildSource({
    ...(form.prelude !== undefined ? { prelude: form.prelude } : {}),
    ...(site === "step" ? { stepSnippet: form.snippet } : { helperSnippet: form.snippet }),
    ...(form.renderBody !== undefined ? { renderBody: form.renderBody } : {}),
  });
}

let configPath = "";
let counter = 0;
const createdDirs: string[] = [];

function writeCartridge(source: string): { slug: string; dir: string } {
  counter += 1;
  const slug = `dkp2-${process.pid}-${counter}`;
  const dir = path.join(FIXTURES_DIR, slug);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "index.ts"), source, "utf8");
  // The static checks need a tsconfig next to the source (F10 runs with static: true).
  writeFileSync(
    path.join(dir, "tsconfig.json"),
    `${JSON.stringify({ extends: "../../../../../cartridges/tsconfig.json", include: ["./**/*.ts"] })}\n`,
    "utf8",
  );
  createdDirs.push(dir);
  return { slug, dir };
}

/**
 * Writes the cartridge, verifies it, and deletes it. The static-checks test removes the whole
 * fixtures folder when it ends, and vitest may run both files at once, so a run whose folder
 * vanished mid-way is repeated.
 */
async function verifySource(source: string, runStatic: boolean): Promise<VerifyResult> {
  let last: VerifyResult | undefined;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const { slug, dir } = writeCartridge(source);
    try {
      last = await verifyCartridge(slug, {
        static: runStatic,
        cartridgesDir: FIXTURES_DIR,
        lintConfigPath: configPath,
        timeoutMs: 60_000,
      });
      if (existsSync(path.join(dir, "index.ts"))) return last;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  if (!last) throw new Error("verifySource did not run");
  return last;
}

function checksReporting(result: VerifyResult, bugClass: BugClass): CheckName[] {
  return result.checks
    .filter((check) => check.failures.some((failure) => failure.bugClass === bugClass))
    .map((check) => check.name);
}

beforeAll(() => {
  configPath = writeFixturesBiomeConfig(repoRoot());
});

afterAll(() => {
  for (const dir of createdDirs) rmSync(dir, { recursive: true, force: true });
});

describe("DK-P2: Verify_Core reports every injected bug", () => {
  it("DK-P2: the live forms cover every Bug_Class and match the table in design.md", () => {
    expect(LIVE_FORMS.map((form) => form.id)).toEqual(["F3", "F5", "F10", "F12", "F16", "F17"]);
    expect(new Set(LIVE_FORMS.map((form) => form.bugClass))).toEqual(new Set(ALL_BUG_CLASSES));
    const rows = new Map<string, string[]>();
    for (const line of readFileSync(DESIGN_PATH, "utf8").split("\n")) {
      const cells = line.split("|").map((cell) => cell.trim());
      const id = cells[1];
      if (id !== undefined && /^F\d+$/.test(id)) rows.set(id, cells);
    }
    expect(rows.size).toBe(17);
    for (const form of LIVE_FORMS) {
      const cells = rows.get(form.id);
      expect(cells?.[3], `${form.id} Bug_Class in design.md`).toBe(`\`${form.bugClass}\``);
      expect(cells?.[4], `${form.id} Caught by in design.md`).toContain(form.designText);
    }
  });

  it("DK-P2: a clean cartridge returns ok: true", async () => {
    const result = await verifySource(buildSource(), false);
    expect(result.ok).toBe(true);
    expect(result.checks.every((c) => c.status === "pass" || c.status === "skipped")).toBe(true);
    expect(result.framesRun).toBeGreaterThan(0);
    expect(result.logsRun).toBeGreaterThan(0);
  }, 120_000);

  const cases = LIVE_FORMS.flatMap((form) =>
    (["step", "helper"] as const).map((site) => ({ form, site })),
  );

  it("DK-P2: every injected form, at every site, is reported with its expected bugClass by an allowed check", async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...cases), async ({ form, site }) => {
        const result = await verifySource(injectedSource(form, site), form.static);
        expect(result.ok, `${form.id} at ${site} must fail`).toBe(false);
        const reporting = checksReporting(result, form.bugClass);
        expect(reporting.length, `${form.id} at ${site} reports ${form.bugClass}`).toBeGreaterThan(
          0,
        );
        // R8.5: the check that catches a form is the one the design table names.
        for (const name of reporting) {
          expect(form.caughtBy, `${form.id} at ${site} was reported by ${name}`).toContain(name);
        }
        if (!form.static) {
          expect(result.checks.find((c) => c.name === "lint")?.status).toBe("skipped");
        }
      }),
      // Every form at both sites runs once as an example; the random runs add repeats.
      { numRuns: 6, examples: cases.map((c) => [c] as [(typeof cases)[number]]) },
    );
  }, 120_000);

  it("DK-P2: F1 (Math.random stored in state) is caught by the lint and a runtime check with every check on", async () => {
    const source = buildSource({ stepSnippet: "probe = Math.floor(Math.random() * 4);" });
    const result = await verifySource(source, true);
    expect(result.ok).toBe(false);
    expect(result.checks.map((c) => c.status)).not.toContain("skipped");
    expect(checksReporting(result, "random")).toContain("lint");
    const runtime = checksReporting(result, "random").filter((name) =>
      EXECUTION_CHECKS.includes(name),
    );
    expect(runtime.length).toBeGreaterThan(0);
  }, 120_000);

  // Known gaps: these return ok: true today. If a fix makes one fail, the test turns red on
  // purpose and the gap moves out of design.md.
  it("DK-P2: KG-1 (a bracket-spelled Math.random on a branch the logs never reach) is a known gap", async () => {
    const source = buildSource({
      stepSnippet: 'if (state.frame > 5000) { probe = Math["random"]() >= 0 ? 0 : 1; }',
    });
    const result = await verifySource(source, false);
    expect({ id: "KG-1", knownGap: true, ok: result.ok }).toEqual({
      id: "KG-1",
      knownGap: true,
      ok: true,
    });
  }, 120_000);

  it("DK-P2: KG-2 (render writes to its input state) is a known gap", async () => {
    const source = buildSource({ renderBody: "state.player.y = (state.player.y + 1) & 127;" });
    const result = await verifySource(source, false);
    expect({ id: "KG-2", knownGap: true, ok: result.ok }).toEqual({
      id: "KG-2",
      knownGap: true,
      ok: true,
    });
  }, 120_000);
});
