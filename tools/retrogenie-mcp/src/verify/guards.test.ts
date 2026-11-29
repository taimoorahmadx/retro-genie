import path from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { makeFixtureDir, removeFixtureDirs } from "./exec-fixtures";
import { type GuardController, installGuards } from "./guards";

// Each entry is a call made from inside the fixture folder, so its stack names the folder.
const CALLS_SOURCE = `export const calls: Record<string, () => unknown> = {
  random: () => Math.random(),
  getRandomValues: () => crypto.getRandomValues(new Uint8Array(2)),
  randomUUID: () => crypto.randomUUID(),
  sin: () => Math.sin(1),
  pow: () => Math.pow(2, 3),
  sqrt: () => Math.sqrt(16),
  dateNow: () => Date.now(),
  newDate: () => new Date(),
  performanceNow: () => performance.now(),
  setTimeout: () => clearTimeout(setTimeout(() => {}, 1000)),
  setInterval: () => clearInterval(setInterval(() => {}, 1000)),
  floor: () => Math.floor(1.5),
  dateZero: () => new Date(0).getTime(),
};
`;

type Calls = Record<string, () => unknown>;

async function importFrom(dir: string): Promise<Record<string, unknown>> {
  return (await import(/* @vite-ignore */ path.join(dir, "index.ts"))) as Record<string, unknown>;
}

let active: GuardController | null = null;

function install(dir: string): GuardController {
  active = installGuards(dir);
  return active;
}

afterEach(() => {
  active?.uninstall();
  active = null;
});
afterAll(removeFixtureDirs);

const BANNED: readonly (readonly [string, "random" | "float_math" | "wall_clock"])[] = [
  ["random", "random"],
  ["getRandomValues", "random"],
  ["randomUUID", "random"],
  ["sin", "float_math"],
  ["pow", "float_math"],
  ["sqrt", "float_math"],
  ["dateNow", "wall_clock"],
  ["newDate", "wall_clock"],
  ["performanceNow", "wall_clock"],
  ["setTimeout", "wall_clock"],
  ["setInterval", "wall_clock"],
];

describe("guards", () => {
  it.each(BANNED)(
    "records %s from cartridge code as %s with the current frame",
    async (key, bugClass) => {
      const dir = makeFixtureDir(CALLS_SOURCE);
      const calls = (await importFrom(dir)).calls as Calls;
      const guards = install(dir);
      guards.setFrame(7);
      calls[key]?.();
      expect(guards.hits()).toStrictEqual([
        { bugClass, location: expect.stringMatching(/index\.ts:\d+$/), frame: 7 },
      ]);
    },
  );

  it("ignores harness calls and allowed functions, returns real values, and restores on uninstall", async () => {
    const dir = makeFixtureDir(CALLS_SOURCE);
    const calls = (await importFrom(dir)).calls as Calls;
    const originalRandom = Math.random;
    const originalNow = Date.now;
    const guards = install(dir);
    expect(() => installGuards(dir)).toThrow();

    // A call whose stack does not name the cartridge folder is never blamed.
    Math.random();
    Date.now();
    new Date();
    expect(calls.floor?.()).toBe(1);
    expect(calls.dateZero?.()).toBe(0);
    expect(guards.hits()).toStrictEqual([]);

    // A wrapper returns what the original returns, and the repeated hit is kept once.
    expect(calls.sqrt?.()).toBe(4);
    guards.setFrame(1);
    calls.random?.();
    guards.setFrame(2);
    calls.random?.();
    const randomHits = guards.hits().filter((hit) => hit.bugClass === "random");
    expect(randomHits).toHaveLength(1);
    expect(randomHits[0]?.frame).toBe(1);
    guards.clearHits();
    expect(guards.hits()).toStrictEqual([]);

    guards.uninstall();
    expect(Math.random).toBe(originalRandom);
    expect(Date.now).toBe(originalNow);
  });

  it("catches a reference captured at module load and a call made during the load", async () => {
    const dir = makeFixtureDir(
      `const r = Math.random;
export const atLoad = r();
export const viaRef = () => r();
`,
    );
    const guards = install(dir);
    const mod = await importFrom(dir);
    expect(guards.hits()).toStrictEqual([
      { bugClass: "random", location: expect.stringMatching(/index\.ts:\d+$/), frame: null },
    ]);
    guards.clearHits();
    (mod.viaRef as () => number)();
    expect(guards.hits()).toHaveLength(1);
    expect(guards.hits()[0]?.bugClass).toBe("random");
  });
});
