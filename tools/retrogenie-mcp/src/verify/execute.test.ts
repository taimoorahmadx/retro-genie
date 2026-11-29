import { toSimMask } from "@retrogenie/console";
import { afterAll, describe, expect, it } from "vitest";
import { cartridgeSource, makeFixtureDir, removeFixtureDirs } from "./exec-fixtures";
import { type ProgressEvent, runChecks, VERIFY_SEED } from "./execute";
import type { CheckResult, ExecCheckName } from "./types";

const ORDER: readonly ExecCheckName[] = ["load", "contract", "frozen_step", "random_logs"];

afterAll(removeFixtureDirs);

function byName(checks: readonly CheckResult[], name: ExecCheckName): CheckResult {
  const found = checks.find((c) => c.name === name);
  if (!found) throw new Error(`no check named ${name}`);
  return found;
}

describe("runChecks", () => {
  it("passes all four checks on a clean cartridge, reports progress, and removes the guards", async () => {
    const dir = makeFixtureDir(cartridgeSource());
    const events: ProgressEvent[] = [];
    const randomBefore = Math.random;
    const result = await runChecks({ slugDir: dir, onProgress: (e) => events.push(e) });

    expect(result.checks.map((c) => c.name)).toEqual(ORDER);
    for (const check of result.checks) {
      expect(check.status).toBe("pass");
      expect(check.failures).toEqual([]);
      expect(check.ms).toBeGreaterThanOrEqual(0);
    }
    // 2 fixed logs plus 25 random-log runs.
    expect(result.logsRun).toBe(27);
    expect(result.framesRun).toBeGreaterThanOrEqual(1225);
    expect(
      events.map((e) => (e.type === "start" ? `start:${e.check}` : `done:${e.result.name}`)),
    ).toEqual(ORDER.flatMap((name) => [`start:${name}`, `done:${name}`]));
    expect(Math.random).toBe(randomBefore);
  });

  it.each([
    ["a missing export", "export const other = 1;\n", 'export "cartridge" is missing'],
    [
      "a value that is not a code cartridge",
      'export const cartridge = { kind: "nope" };\n',
      'export "cartridge" is not a code cartridge',
    ],
    ["a throw at import", 'throw new Error("boom at import");\n', "boom at import"],
  ])("fails load and skips the rest for %s", async (_label, source, detail) => {
    const dir = makeFixtureDir(source);
    const result = await runChecks({ slugDir: dir });

    expect(result.checks.map((c) => c.name)).toEqual(ORDER);
    const load = byName(result.checks, "load");
    expect(load.status).toBe("fail");
    expect(load.failures[0]?.bugClass).toBeNull();
    expect(load.failures[0]?.detail).toBe(detail);
    for (const name of ["contract", "frozen_step", "random_logs"] as const) {
      const check = byName(result.checks, name);
      expect(check.status).toBe("skipped");
      expect(check.failures).toEqual([]);
    }
    expect(result.logsRun).toBe(0);
    expect(result.framesRun).toBe(0);
  });

  it("fails load with the guard class when the cartridge reads the clock at import, and still runs the rest", async () => {
    const dir = makeFixtureDir(
      cartridgeSource({ prelude: "const stampedAt = Date.now();\nvoid stampedAt;" }),
    );
    const result = await runChecks({ slugDir: dir });

    const load = byName(result.checks, "load");
    expect(load.status).toBe("fail");
    expect(load.failures[0]?.bugClass).toBe("wall_clock");
    expect(load.failures[0]?.location).toMatch(/index\.ts:\d+$/);
    for (const name of ["contract", "frozen_step", "random_logs"] as const) {
      expect(byName(result.checks, name).status).not.toBe("skipped");
    }
  });

  it("reports a shrunk seed and log for a bug only some game seeds trigger, the same on every run", async () => {
    // Seed 1 (the fixed logs) never takes this branch, so only random_logs can find it.
    const dir = makeFixtureDir(
      cartridgeSource({ stepBody: "if (state.seed > 0x80000000) { state.frame += 1; }" }),
    );
    const first = await runChecks({ slugDir: dir });
    const second = await runChecks({ slugDir: dir });

    expect(byName(first.checks, "contract").status).toBe("pass");
    expect(byName(first.checks, "frozen_step").status).toBe("pass");
    const randomLogs = byName(first.checks, "random_logs");
    expect(randomLogs.status).toBe("fail");
    const failure = randomLogs.failures[0];
    expect(failure?.bugClass).toBe("state_mutation");
    expect(failure?.detail).toContain(String(VERIFY_SEED));
    const replay = failure?.replay;
    expect(replay).toBeDefined();
    expect(Number.isInteger(replay?.seed)).toBe(true);
    expect(replay?.seed).toBeGreaterThan(0x80000000);
    expect(replay?.seed).toBeLessThanOrEqual(0xffffffff);
    const log = Buffer.from(replay?.log ?? "", "base64");
    expect(log.length).toBeGreaterThanOrEqual(1);
    expect(log.length).toBeLessThanOrEqual(600);
    // The Start bit is reserved for the host, so a generated log never sets it.
    expect(log.every((byte) => byte === toSimMask(byte))).toBe(true);
    expect(byName(second.checks, "random_logs").failures[0]?.replay).toEqual(replay);
  });

  it("fails the contract check on an unstable render and names the path of a nested write", async () => {
    // The counter is hidden module state: the hash cannot see it, only a render replay can.
    const render = makeFixtureDir(
      cartridgeSource({
        prelude: "let counter = 0;",
        stepBody: "counter += 1;",
        renderBody: "fb[counter % 20000] = 2;",
      }),
    );
    const renderResult = await runChecks({ slugDir: render });
    const contract = byName(renderResult.checks, "contract");
    expect(contract.status).toBe("fail");
    expect(contract.failures[0]?.bugClass).toBe("unstable_render");
    expect(contract.failures[0]?.frame).not.toBeNull();
    expect((contract.failures[0]?.frame ?? 1) % 30).toBe(0);
    expect(byName(renderResult.checks, "frozen_step").status).toBe("pass");

    // The hash leaves player.y out, so the contract check passes and the frozen step fails.
    const nested = makeFixtureDir(cartridgeSource({ stepBody: "state.player.y += 1;" }));
    const nestedResult = await runChecks({ slugDir: nested });
    expect(byName(nestedResult.checks, "contract").status).toBe("pass");
    const frozen = byName(nestedResult.checks, "frozen_step");
    expect(frozen.status).toBe("fail");
    expect(frozen.failures[0]?.bugClass).toBe("state_mutation");
    expect(frozen.failures[0]?.path).toBe("state.player.y");
    expect(frozen.failures[0]?.frame).toBe(0);
  });
});
