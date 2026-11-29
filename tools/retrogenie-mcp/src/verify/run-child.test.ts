import { afterAll, describe, expect, it } from "vitest";
import { cartridgeSource, makeFixtureDir, removeFixtureDirs } from "./exec-fixtures";
import type { ProgressEvent } from "./execute";
import { OUTPUT_CAP_BYTES, runChild } from "./run-child";

// Generous: the child starts node with tsx and imports the console before the first check.
const TIMEOUT_MS = 6000;

afterAll(removeFixtureDirs);

describe("runChild", () => {
  it("kills a step that never returns and blames the check that was running", async () => {
    const dir = makeFixtureDir(
      cartridgeSource({ stepBody: "if (state.frame >= 0) { for (;;) {} }" }),
    );
    const events: ProgressEvent[] = [];
    const started = performance.now();
    const result = await runChild({
      slugDir: dir,
      timeoutMs: TIMEOUT_MS,
      onProgress: (e) => events.push(e),
    });

    expect(performance.now() - started).toBeLessThan(TIMEOUT_MS + 10_000);
    expect(result.timedOut).toBe(true);
    expect(result.checks.map((c) => c.status)).toEqual(["pass", "fail", "skipped", "skipped"]);
    const failure = result.checks[1]?.failures[0];
    expect(result.checks[1]?.name).toBe("contract");
    expect(failure?.bugClass).toBeNull();
    expect(failure?.frame).toBeNull();
    expect(failure?.detail).toBe(
      `no result after ${TIMEOUT_MS} ms: the cartridge may loop forever in step, render, or hash`,
    );
    expect(events).toContainEqual({ type: "start", check: "contract" });
  });

  it("returns a normal result with a failed load when the cartridge calls process.exit at import", async () => {
    const dir = makeFixtureDir(cartridgeSource({ prelude: "process.exit(3);" }));
    const result = await runChild({ slugDir: dir, timeoutMs: TIMEOUT_MS });

    expect(result.timedOut).toBe(false);
    expect(result.exitCode).toBe(3);
    expect(result.checks.map((c) => c.name)).toEqual([
      "load",
      "contract",
      "frozen_step",
      "random_logs",
    ]);
    expect(result.checks.map((c) => c.status)).toEqual(["fail", "skipped", "skipped", "skipped"]);
    const failure = result.checks[0]?.failures[0];
    expect(failure?.bugClass).toBeNull();
    expect(failure?.frame).toBeNull();
    expect(failure?.detail).toContain("exited with code 3 before it replied");
    expect(result.logsRun).toBe(0);
    expect(result.framesRun).toBe(0);
  });

  it("passes a clean run with captured output, keeping only the first bytes past the cap", async () => {
    const dir = makeFixtureDir(
      cartridgeSource({
        prelude: 'console.log("hello from fixture");\nprocess.stdout.write("x".repeat(200_000));',
      }),
    );
    const events: ProgressEvent[] = [];
    const result = await runChild({
      slugDir: dir,
      timeoutMs: 30_000,
      onProgress: (e) => events.push(e),
    });

    expect(OUTPUT_CAP_BYTES).toBe(65536);
    expect(result.timedOut).toBe(false);
    expect(result.exitCode).toBe(0);
    expect(result.checks.map((c) => c.status)).toEqual(["pass", "pass", "pass", "pass"]);
    expect(result.logsRun).toBe(27);
    expect(result.framesRun).toBeGreaterThanOrEqual(1225);
    expect(result.stdout.startsWith("hello from fixture")).toBe(true);
    expect(Buffer.byteLength(result.stdout)).toBeLessThanOrEqual(OUTPUT_CAP_BYTES);
    expect(Buffer.byteLength(result.stdout)).toBeGreaterThan(1000);
    expect(events.filter((e) => e.type === "start")).toHaveLength(4);
    expect(events.filter((e) => e.type === "done")).toHaveLength(4);
  });
});
