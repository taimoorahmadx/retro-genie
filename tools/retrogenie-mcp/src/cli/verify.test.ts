import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { repoRoot } from "../paths";
import { verifyCartridge } from "../verify/core";

const ROOT = repoRoot();
const CLI_PATH = path.join(ROOT, "tools/retrogenie-mcp/src/cli/verify.ts");
const TSX_BIN = path.join(ROOT, "tools/retrogenie-mcp/node_modules/.bin/tsx");

const tempDirs: string[] = [];

function makeTempRepo(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "rg-cli-git-"));
  tempDirs.push(dir);
  return dir;
}

function runCli(args: string[], cwd: string = ROOT) {
  return spawnSync(TSX_BIN, [CLI_PATH, ...args], {
    cwd,
    encoding: "utf8",
    timeout: 60_000,
  });
}

afterAll(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("verify CLI", () => {
  it("exits 0 on pass and prints matching VerifyResult with --json", async () => {
    const fnResult = await verifyCartridge("hello-ghost", { static: false });
    const res = runCli(["hello-ghost", "--no-static", "--json"]);
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout);
    expect(parsed.slug).toBe(fnResult.slug);
    expect(parsed.ok).toBe(fnResult.ok);
    expect(parsed.framesRun).toBe(fnResult.framesRun);
    expect(parsed.logsRun).toBe(fnResult.logsRun);
    expect(parsed.checks.map((c: { name: string; status: string }) => [c.name, c.status])).toEqual(
      fnResult.checks.map((c) => [c.name, c.status]),
    );
  }, 60_000);

  it("exits 1 on a failing fixture and honors --timeout, --seed, and --log", () => {
    const dir = makeTempRepo();
    const cartDir = path.join(dir, "cartridges", "bad-cart");
    mkdirSync(cartDir, { recursive: true });
    writeFileSync(path.join(cartDir, "index.ts"), "export const nope = true;\n", "utf8");

    const logB64 = Buffer.from([0, 1, 2]).toString("base64");
    const res = runCli([
      "bad-cart",
      "--no-static",
      "--timeout",
      "5000",
      "--seed",
      "42",
      "--log",
      logB64,
      "--cartridges-dir",
      path.join(dir, "cartridges"),
    ]);
    expect(res.status).toBe(1);
    expect(res.stdout).toContain("bad-cart");
  }, 30_000);

  it("exits 2 for bad arguments or an unsafe slug", () => {
    expect(runCli([]).status).toBe(2);
    expect(runCli(["../escape"]).status).toBe(2);
    expect(runCli(["hello-ghost", "--unknown-flag"]).status).toBe(2);
    expect(runCli(["hello-ghost", "--timeout", "not-a-number"]).status).toBe(2);
  });

  it("verifies every folder in cartridges/ with --all", () => {
    const res = runCli(["--all", "--no-static", "--json"]);
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as Array<{ slug: string; ok: boolean }>;
    expect(parsed.some((r) => r.slug === "hello-ghost" && r.ok)).toBe(true);
  }, 60_000);

  it("verifies only uncommitted cartridge folders under cartridges/ with --changed", () => {
    const repo = makeTempRepo();
    execFileSync("git", ["init"], { cwd: repo });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: repo });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: repo });

    const cleanCart = path.join(repo, "cartridges", "clean-cart");
    const dirtyCart = path.join(repo, "cartridges", "dirty-cart");
    mkdirSync(cleanCart, { recursive: true });
    mkdirSync(dirtyCart, { recursive: true });
    writeFileSync(path.join(cleanCart, "index.ts"), "export const x = 1;\n", "utf8");
    writeFileSync(path.join(dirtyCart, "index.ts"), "export const x = 1;\n", "utf8");
    execFileSync("git", ["add", "."], { cwd: repo });
    execFileSync("git", ["commit", "-m", "init"], { cwd: repo });

    // Modify only dirty-cart (uncommitted)
    writeFileSync(path.join(dirtyCart, "index.ts"), "export const x = 2;\n", "utf8");

    const res = runCli(["--changed", "--no-static", "--json"], repo);
    expect(res.status).toBe(1);
    const parsed = JSON.parse(res.stdout) as Array<{ slug: string; ok: boolean }>;
    expect(parsed.map((r) => r.slug)).toEqual(["dirty-cart"]);
  }, 30_000);
});
