import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { repoRoot } from "../paths";
import { verifyCartridge } from "./core";

const tempDirs: string[] = [];

function makeTempCartridgesDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "rg-core-"));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("verifyCartridge", () => {
  it("passes hello-ghost with every check including typecheck and lint", async () => {
    const result = await verifyCartridge("hello-ghost");
    expect(result.slug).toBe("hello-ghost");
    expect(result.ok).toBe(true);
    expect(result.framesRun).toBeGreaterThanOrEqual(1225);
    expect(result.logsRun).toBe(27);
    expect(result.totalMs).toBeGreaterThanOrEqual(0);
    expect(result.checks.map((c) => c.name)).toEqual([
      "typecheck",
      "lint",
      "load",
      "contract",
      "frozen_step",
      "random_logs",
    ]);
    for (const check of result.checks) {
      expect(check.status).toBe("pass");
      expect(check.failures).toEqual([]);
      expect(check.ms).toBeGreaterThanOrEqual(0);
    }
  }, 60_000);

  it("marks static checks skipped when static is false", async () => {
    const result = await verifyCartridge("hello-ghost", { static: false });
    expect(result.ok).toBe(true);
    const byName = new Map(result.checks.map((c) => [c.name, c]));
    expect(byName.get("typecheck")?.status).toBe("skipped");
    expect(byName.get("lint")?.status).toBe("skipped");
    expect(byName.get("load")?.status).toBe("pass");
    expect(byName.get("contract")?.status).toBe("pass");
    expect(byName.get("frozen_step")?.status).toBe("pass");
    expect(byName.get("random_logs")?.status).toBe("pass");
  }, 30_000);

  it("skips later execution checks when load fails", async () => {
    const dir = makeTempCartridgesDir();
    const cartDir = path.join(dir, "broken-load");
    mkdirSync(cartDir, { recursive: true });
    writeFileSync(path.join(cartDir, "index.ts"), "export const notCartridge = 1;\n", "utf8");

    const result = await verifyCartridge("broken-load", {
      static: false,
      cartridgesDir: dir,
    });
    expect(result.ok).toBe(false);
    expect(result.framesRun).toBe(0);
    expect(result.logsRun).toBe(0);
    const byName = new Map(result.checks.map((c) => [c.name, c]));
    expect(byName.get("load")?.status).toBe("fail");
    expect(byName.get("contract")?.status).toBe("skipped");
    expect(byName.get("frozen_step")?.status).toBe("skipped");
    expect(byName.get("random_logs")?.status).toBe("skipped");
  }, 30_000);

  it("rejects an unsafe slug before reading any files", async () => {
    await expect(verifyCartridge("../etc/passwd")).rejects.toThrow();
    await expect(verifyCartridge("Bad_Slug")).rejects.toThrow();
    expect(repoRoot()).toBeTruthy();
  });
});
