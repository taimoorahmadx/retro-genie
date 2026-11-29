// Runs the four execution checks (load, contract, frozen_step, random_logs) on one cartridge.
// Spec: dev-kit, task 4.8; design "Verify_Core" and "Inside the child". This module runs inside
// the cartridge child process (child-entry.ts), so it may not use the cartridge's own globals.
import {
  type ContractViolation,
  checkSimulationContract,
  runFrames,
  type Simulation,
  toSimMask,
} from "@retrogenie/console";
import {
  type CodeCartridge,
  frozenStep,
  StateMutationError,
  UnsupportedStateError,
} from "@retrogenie/devkit";
import { lcgLog } from "@retrogenie/devkit/testing";
import fc from "fast-check";
import { type GuardController, type GuardHit, installGuards } from "./guards";
import { loadCartridge } from "./load";
import type { BugClass } from "./static-checks";
import type { CheckName, CheckResult, ExecCheckName, Failure } from "./types";

/** Fixed fast-check seed, so a random_logs run is the same on every machine (R8.6). */
export const VERIFY_SEED = 0x5eed;

const GAME_SEED = 1;
const LOG_FRAMES = 600;
const CHECKPOINT_EVERY = 30;
const RANDOM_RUNS = 25;
const RANDOM_LOG_MAX = 600;
const SEED_MAX = 0xffffffff;

export type ProgressEvent =
  | { readonly type: "start"; readonly check: CheckName }
  | { readonly type: "done"; readonly result: CheckResult };

export interface ExecuteResult {
  readonly checks: readonly CheckResult[];
  readonly framesRun: number;
  readonly logsRun: number;
}

export interface ExecuteOptions {
  readonly slugDir: string;
  readonly seed?: number;
  readonly log?: string;
  readonly onProgress?: (event: ProgressEvent) => void;
}

/** Counts shared by every check in one run, and the frame the guards should blame. */
interface Harness {
  readonly guards: GuardController;
  readonly stats: { frames: number; logs: number };
  readonly cursor: { frame: number; stepFrame: number };
}

const BUG_HINT: Record<BugClass, string> = {
  state_mutation: "A step must not write to its input state. Build and return a new state object.",
  random: "Use the seeded PRNG kept in the state (rngNext), never Math.random or crypto.",
  wall_clock: "Use the frame count kept in the state, never the clock.",
  unstable_render: "render must depend only on its state argument. Keep counters in the state.",
  float_math: "Use integer or fixed-point math (fxMul, fxSin), not Math float functions or **.",
  nondeterminism_unknown:
    "The same seed and input log gave different hashes. Keep every value that changes the game in the state.",
};

const LOAD_HINT =
  'Export a value named "cartridge" made with defineCartridge from @retrogenie/devkit.';
const UNSUPPORTED_HINT =
  "Keep state as plain data: numbers, strings, booleans, arrays, typed arrays, Map, Set, and plain objects.";
const THREW_HINT = "The cartridge threw an error. Check step, render, and hash for a bug.";
const RANDOM_HINT =
  "A generated input log and seed show this bug. Replay the failure with the replay fields.";

/** Runs every execution check in order. A check that cannot run is reported as skipped. */
export async function runChecks(options: ExecuteOptions): Promise<ExecuteResult> {
  const guards = installGuards(options.slugDir);
  const h: Harness = {
    guards,
    stats: { frames: 0, logs: 0 },
    cursor: { frame: 0, stepFrame: 0 },
  };
  const emit = options.onProgress ?? (() => undefined);
  const loaded: { cartridge: CodeCartridge<unknown> | null } = { cartridge: null };
  const checks: CheckResult[] = [];

  try {
    checks.push(
      await runCheck("load", emit, h, async () => {
        const result = await loadCartridge(options.slugDir);
        const failures: Failure[] = [];
        if (result.ok) {
          loaded.cartridge = result.cartridge;
        } else {
          failures.push({ bugClass: null, frame: null, detail: result.detail, hint: LOAD_HINT });
        }
        return [...failures, ...hitFailures(takeHits(h))];
      }),
    );

    const cartridge = loaded.cartridge;
    if (cartridge === null) {
      for (const name of ["contract", "frozen_step", "random_logs"] as const) {
        checks.push(skipped(name));
      }
    } else {
      const seed = options.seed ?? GAME_SEED;
      const logs =
        options.log !== undefined
          ? [Uint8Array.from(Buffer.from(options.log, "base64"), (b) => toSimMask(b))]
          : fixedLogs();
      checks.push(
        await runCheck("contract", emit, h, () => {
          const failures: Failure[] = [];
          for (const log of logs) {
            h.stats.logs += 1;
            failures.push(...contractFailures(h, cartridge, log, seed));
          }
          return failures;
        }),
      );
      checks.push(
        await runCheck("frozen_step", emit, h, () => {
          const failures: Failure[] = [];
          for (const log of logs) {
            failures.push(...frozenFailures(h, cartridge, log, seed));
          }
          return failures;
        }),
      );
      checks.push(await runCheck("random_logs", emit, h, () => randomLogs(h, cartridge)));
    }
  } finally {
    guards.uninstall();
  }

  return { checks, framesRun: h.stats.frames, logsRun: h.stats.logs };
}

function skipped(name: ExecCheckName): CheckResult {
  return { name, status: "skipped", failures: [], ms: 0 };
}

async function runCheck(
  name: CheckName,
  emit: (event: ProgressEvent) => void,
  h: Harness,
  body: () => Failure[] | Promise<Failure[]>,
): Promise<CheckResult> {
  emit({ type: "start", check: name });
  const started = performance.now();
  let failures: Failure[];
  try {
    failures = await body();
  } catch (err) {
    h.guards.clearHits();
    const message = err instanceof Error ? err.message : String(err);
    failures = [
      { bugClass: null, frame: null, detail: `the cartridge threw: ${message}`, hint: THREW_HINT },
    ];
  }
  const result: CheckResult = {
    name,
    status: failures.length > 0 ? "fail" : "pass",
    failures,
    ms: performance.now() - started,
  };
  emit({ type: "done", result });
  return result;
}

function fixedLogs(): Uint8Array[] {
  return [new Uint8Array(LOG_FRAMES), lcgLog(LOG_FRAMES)];
}

/**
 * Wraps the cartridge simulation so each step and render tells the guards which frame it is in.
 * The step frame is kept separately, because a snapshot error is thrown after the step returns.
 */
function framed<S>(sim: Simulation<S>, h: Harness): Simulation<S> {
  return {
    step(state, buttons) {
      h.cursor.stepFrame = h.cursor.frame;
      h.guards.setFrame(h.cursor.frame);
      h.stats.frames += 1;
      const result = sim.step(state, buttons);
      h.cursor.frame += 1;
      return result;
    },
    render(state, target) {
      h.guards.setFrame(h.cursor.frame);
      return sim.render(state, target);
    },
    hash(state) {
      return sim.hash(state);
    },
  };
}

function startRun(h: Harness): void {
  h.cursor.frame = 0;
  h.cursor.stepFrame = 0;
  h.guards.setFrame(null);
}

/** Returns the guard hits recorded so far and clears them, so each check reports its own. */
function takeHits(h: Harness): GuardHit[] {
  const hits = h.guards.hits();
  h.guards.clearHits();
  return hits;
}

function hitFailures(hits: readonly GuardHit[]): Failure[] {
  return hits.map((hit) => ({
    bugClass: hit.bugClass,
    frame: hit.frame,
    location: hit.location,
    detail: `cartridge code called a ${hit.bugClass} source at ${hit.location}`,
    hint: BUG_HINT[hit.bugClass],
  }));
}

/** The console contract check, plus a render replay that the console check cannot do. */
function contractFailures(
  h: Harness,
  cartridge: CodeCartridge<unknown>,
  log: Uint8Array,
  seed: number,
): Failure[] {
  const sim = framed(cartridge.simulation, h);
  const makeInitial = (): unknown => {
    startRun(h);
    return cartridge.initial(seed);
  };
  const violations = checkSimulationContract(sim, makeInitial, log, {
    checkpointEvery: CHECKPOINT_EVERY,
  });
  const replay = replayMismatch(sim, makeInitial, log);
  const hits = takeHits(h);

  const failures: Failure[] = [];
  for (const violation of violations) {
    // A guard hit is more precise evidence than an unknown nondeterminism, so the hit is reported.
    if (violation.code === "nondeterministic" && hits.length > 0) continue;
    failures.push(violationFailure(violation));
  }
  if (replay !== null && !violations.some((v) => v.code === "render_unstable")) {
    failures.push(replay);
  }
  failures.push(...hitFailures(hits));
  return failures;
}

function violationFailure(violation: ContractViolation): Failure {
  const bugClass: BugClass =
    violation.code === "mutated_input"
      ? "state_mutation"
      : violation.code === "render_unstable"
        ? "unstable_render"
        : "nondeterminism_unknown";
  return {
    bugClass,
    frame: frameIn(violation.detail),
    detail: violation.detail,
    hint: BUG_HINT[bugClass],
  };
}

/** The console messages name the frame as "frame N", so the number is read back from the text. */
function frameIn(text: string): number | null {
  const match = /frame (\d+)/.exec(text);
  return match?.[1] === undefined ? null : Number.parseInt(match[1], 10);
}

/** Runs the same log twice and compares every checkpoint's pixels. */
function replayMismatch(
  sim: Simulation<unknown>,
  makeInitial: () => unknown,
  log: Uint8Array,
): Failure | null {
  const first = renderTrace(sim, makeInitial, log);
  const second = renderTrace(sim, makeInitial, log);
  for (let k = 0; k < first.length; k++) {
    const a = first[k];
    const b = second[k];
    if (a === undefined || b === undefined) continue;
    if (!sameBytes(a.bytes, b.bytes)) {
      return {
        bugClass: "unstable_render",
        frame: a.frame,
        detail: `rendering frame ${a.frame} gave different pixels on two replays of the same log`,
        hint: BUG_HINT.unstable_render,
      };
    }
  }
  return null;
}

function renderTrace(
  sim: Simulation<unknown>,
  makeInitial: () => unknown,
  log: Uint8Array,
): { frame: number; bytes: Uint8Array }[] {
  const out: { frame: number; bytes: Uint8Array }[] = [];
  let state = makeInitial();
  for (let i = 0; ; i++) {
    if (i % CHECKPOINT_EVERY === 0 || i === log.length) {
      out.push({ frame: i, bytes: Uint8Array.from(sim.render(state)) });
    }
    if (i === log.length) return out;
    state = sim.step(state, log[i] ?? 0).state;
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** Runs one log through `frozenStep`. Each failure is a write, or a state the guard cannot read. */
function frozenFailures(
  h: Harness,
  cartridge: CodeCartridge<unknown>,
  log: Uint8Array,
  seed: number,
): Failure[] {
  const sim = framed(cartridge.simulation, h);
  const makeInitial = (): unknown => {
    startRun(h);
    return cartridge.initial(seed);
  };
  const failures: Failure[] = [];
  try {
    runFrames(frozenStep(sim), makeInitial(), log, { checkpointEvery: CHECKPOINT_EVERY });
  } catch (err) {
    if (err instanceof StateMutationError) {
      failures.push({
        bugClass: "state_mutation",
        frame: h.cursor.stepFrame,
        path: err.path,
        detail: err.message,
        hint: BUG_HINT.state_mutation,
      });
    } else if (err instanceof UnsupportedStateError) {
      failures.push({
        bugClass: null,
        frame: h.cursor.stepFrame,
        path: err.path,
        detail: err.message,
        hint: UNSUPPORTED_HINT,
      });
    } else {
      throw err;
    }
  }
  return [...failures, ...hitFailures(takeHits(h))];
}

/** The first problem in one generated run, or null when the run is clean. */
function firstFailure(
  h: Harness,
  cartridge: CodeCartridge<unknown>,
  log: Uint8Array,
  seed: number,
): Failure | null {
  const contract = contractFailures(h, cartridge, log, seed);
  if (contract.length > 0) return contract[0] ?? null;
  return frozenFailures(h, cartridge, log, seed)[0] ?? null;
}

/** Generates input logs and game seeds with a fixed fast-check seed, then shrinks the first failure. */
function randomLogs(h: Harness, cartridge: CodeCartridge<unknown>): Failure[] {
  const logArb = fc
    .uint8Array({ minLength: 1, maxLength: RANDOM_LOG_MAX })
    .map((raw) => raw.map((byte) => toSimMask(byte)));
  const seedArb = fc.nat({ max: SEED_MAX });
  const details = fc.check(
    fc.property(logArb, seedArb, (log, seed) => {
      h.stats.logs += 1;
      return firstFailure(h, cartridge, log, seed) === null;
    }),
    { seed: VERIFY_SEED, numRuns: RANDOM_RUNS },
  );
  if (!details.failed) return [];

  const counterexample = details.counterexample as [Uint8Array, number] | null;
  if (counterexample === null) {
    return [
      {
        bugClass: null,
        frame: null,
        detail: "fast-check reported a failure with no input",
        hint: RANDOM_HINT,
      },
    ];
  }
  const [log, seed] = counterexample;
  const found = firstFailure(h, cartridge, log, seed) ?? {
    bugClass: null,
    frame: null,
    detail: "the shrunk input passed when it was run again",
    hint: RANDOM_HINT,
  };
  return [
    {
      ...found,
      detail: `fast-check seed ${VERIFY_SEED} found this input, shrunk to ${log.length} frames: ${found.detail}`,
      hint: RANDOM_HINT,
      replay: { seed, log: Buffer.from(log).toString("base64") },
    },
  ];
}
