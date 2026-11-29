// Runtime guards for cartridge code. They wrap the clock, random, and float Math globals, so a
// call made from the cartridge folder is recorded while the real value still comes back.
// Spec: dev-kit, task 4.8; design "Verify_Core", "Inside the child".
//
// Why runtime guards when Biome lints the same calls: lint sees only the spellings it matches.
// `Math["random"]()`, `globalThis.Date.now()`, and a captured `const r = Math.random` reach
// the wrapper, because it replaces the property the cartridge reads at call time.
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { BugClass } from "./static-checks";

export type GuardClass = Extract<BugClass, "random" | "float_math" | "wall_clock">;

export interface GuardHit {
  readonly bugClass: GuardClass;
  readonly location: string;
  readonly frame: number | null;
}

export interface GuardController {
  setFrame(frame: number | null): void;
  hits(): GuardHit[];
  clearHits(): void;
  uninstall(): void;
}

// Kept in step with biome-plugins/determinism.grit. `random` is listed under random, not here.
const FLOAT_MATH_FUNCTIONS = [
  "sin",
  "cos",
  "tan",
  "asin",
  "acos",
  "atan",
  "atan2",
  "sinh",
  "cosh",
  "tanh",
  "asinh",
  "acosh",
  "atanh",
  "pow",
  "exp",
  "expm1",
  "log",
  "log1p",
  "log2",
  "log10",
  "cbrt",
  "hypot",
  "sqrt",
] as const;

// Enough frames to reach the cartridge frame below a deep harness stack.
const STACK_LIMIT = 50;

let installed = false;

interface Patch {
  readonly target: object;
  readonly key: PropertyKey;
  readonly original: PropertyDescriptor | undefined;
}

/**
 * Installs the guards for the cartridge in `slugDir`. Only one set may be installed at a time,
 * because each set replaces the globals. Call `uninstall` in a `finally`.
 */
export function installGuards(slugDir: string): GuardController {
  if (installed) {
    throw new Error("cartridge guards are already installed");
  }
  installed = true;

  const folder = path.resolve(slugDir);
  const needles = [`${folder}${path.sep}`, `${pathToFileURL(folder).href}/`];
  let currentFrame: number | null = null;
  let hitList: GuardHit[] = [];
  let seen = new Set<string>();
  const patches: Patch[] = [];

  const record = (bugClass: GuardClass): void => {
    const previousLimit = Error.stackTraceLimit;
    Error.stackTraceLimit = STACK_LIMIT;
    const stack = new Error().stack ?? "";
    Error.stackTraceLimit = previousLimit;
    const line = stack.split("\n").find((l) => needles.some((n) => l.includes(n)));
    if (line === undefined) return;
    const location = locationOf(line, folder);
    const key = `${bugClass}|${location}`;
    if (seen.has(key)) return;
    seen.add(key);
    hitList.push({ bugClass, location, frame: currentFrame });
  };

  const patch = (target: object, key: PropertyKey, replacement: unknown): void => {
    const original = Object.getOwnPropertyDescriptor(target, key);
    patches.push({ target, key, original });
    Object.defineProperty(target, key, {
      value: replacement,
      writable: true,
      configurable: true,
      enumerable: original?.enumerable ?? false,
    });
  };

  const guarded = <F extends (...args: never[]) => unknown>(
    original: F,
    bugClass: GuardClass,
  ): F => {
    const wrapper = function (this: unknown, ...args: Parameters<F>): ReturnType<F> {
      record(bugClass);
      return original.apply(this, args as never) as ReturnType<F>;
    };
    return wrapper as unknown as F;
  };

  const RealDate = Date;
  class GuardedDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) record("wall_clock");
      super(...(args as ConstructorParameters<typeof RealDate>));
    }
    static override now(): number {
      record("wall_clock");
      return RealDate.now();
    }
  }

  const random = Math.random;
  patch(Math, "random", guarded(random, "random"));
  const getRandomValues = crypto.getRandomValues;
  patch(crypto, "getRandomValues", guarded(getRandomValues, "random"));
  const randomUUID = crypto.randomUUID;
  patch(crypto, "randomUUID", guarded(randomUUID, "random"));

  for (const name of FLOAT_MATH_FUNCTIONS) {
    const original = Math[name];
    patch(Math, name, guarded(original, "float_math"));
  }

  patch(globalThis, "Date", GuardedDate);
  patch(performance, "now", guarded(performance.now, "wall_clock"));
  patch(globalThis, "setTimeout", guarded(setTimeout, "wall_clock"));
  patch(globalThis, "setInterval", guarded(setInterval, "wall_clock"));
  // Browsers have requestAnimationFrame and Node does not, so it is patched only when present.
  const frameGlobal = globalThis as {
    requestAnimationFrame?: (callback: (time: number) => void) => number;
  };
  if (typeof frameGlobal.requestAnimationFrame === "function") {
    patch(
      globalThis,
      "requestAnimationFrame",
      guarded(frameGlobal.requestAnimationFrame, "wall_clock"),
    );
  }

  let uninstalled = false;
  return {
    setFrame(frame) {
      currentFrame = frame;
    },
    hits() {
      return hitList.map((hit) => ({ ...hit }));
    },
    clearHits() {
      hitList = [];
      seen = new Set<string>();
    },
    uninstall() {
      if (uninstalled) return;
      uninstalled = true;
      for (const { target, key, original } of patches.reverse()) {
        if (original === undefined) {
          Reflect.deleteProperty(target, key);
        } else {
          Object.defineProperty(target, key, original);
        }
      }
      installed = false;
    },
  };
}

/** Turns a stack line into `file:line`, with the file as a plain path when it was a file URL. */
function locationOf(stackLine: string, folder: string): string {
  const match = /((?:file:\/\/)?[^\s()]+?):(\d+):\d+\)?\s*$/.exec(stackLine.trim());
  if (!match) return folder;
  const raw = match[1] ?? folder;
  const file = raw.startsWith("file://") ? fileURLToPath(raw) : raw;
  return `${file}:${match[2] ?? "0"}`;
}
