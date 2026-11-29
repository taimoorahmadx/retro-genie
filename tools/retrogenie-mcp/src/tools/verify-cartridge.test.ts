import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { type VerifyResult, verifyCartridge } from "../verify/core";
import { verifyCartridgeTool } from "./verify-cartridge";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("../../../..", import.meta.url)));
const CTX = { repoRoot: REPO_ROOT };

const tempSlugs: string[] = [];

function createTempCartridge(slug: string, indexSource: string): string {
  tempSlugs.push(slug);
  const dir = path.join(REPO_ROOT, "cartridges", slug);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "index.ts"), indexSource, "utf8");
  return slug;
}

afterEach(() => {
  while (tempSlugs.length > 0) {
    const slug = tempSlugs.pop();
    if (slug) {
      rmSync(path.join(REPO_ROOT, "cartridges", slug), { recursive: true, force: true });
    }
  }
});

describe("verify_cartridge tool", () => {
  it("returns the same JSON structure and results as verifyCartridge", async () => {
    const direct = await verifyCartridge("hello-ghost", { cwd: REPO_ROOT });
    const toolRes = await verifyCartridgeTool.run({ slug: "hello-ghost" }, CTX);

    expect(toolRes.isError).not.toBe(true);
    const parsed = JSON.parse(
      (toolRes.content[0] as { type: "text"; text: string }).text,
    ) as VerifyResult;
    expect(parsed.ok).toBe(direct.ok);
    expect(parsed.slug).toBe(direct.slug);
    expect(parsed.framesRun).toBe(direct.framesRun);
    expect(parsed.logsRun).toBe(direct.logsRun);
    expect(
      parsed.checks.map((c) => ({ name: c.name, status: c.status, failures: c.failures })),
    ).toEqual(direct.checks.map((c) => ({ name: c.name, status: c.status, failures: c.failures })));
  }, 60_000);

  it("returns a normal VerifyResult on timeout and keeps answering the next call", async () => {
    const slug = createTempCartridge(
      "temp-verify-hang",
      `import { createFramebuffer, DEFAULT_PALETTE_ID } from "@retrogenie/console";
import { defineCartridge } from "@retrogenie/devkit";
export const cartridge = defineCartridge({
  title: "HANG",
  paletteId: DEFAULT_PALETTE_ID,
  initial: () => ({ frame: 0 }),
  simulation: {
    step: () => { while (true) {} },
    render: () => createFramebuffer(),
    hash: (s: { frame: number }) => s.frame,
  },
});
`,
    );

    const timedOut = await verifyCartridgeTool.run({ slug, timeoutMs: 1000 }, CTX);
    expect(timedOut.isError).not.toBe(true);
    const payload = JSON.parse(
      (timedOut.content[0] as { type: "text"; text: string }).text,
    ) as VerifyResult;
    expect(payload.ok).toBe(false);
    expect(payload.checks.some((c) => c.status === "fail")).toBe(true);

    const next = await verifyCartridgeTool.run({ slug: "hello-ghost" }, CTX);
    expect(next.isError).not.toBe(true);
    const nextPayload = JSON.parse(
      (next.content[0] as { type: "text"; text: string }).text,
    ) as VerifyResult;
    expect(nextPayload.ok).toBe(true);
  }, 60_000);

  it("returns a tool error when timeoutMs is outside 1000..120000", async () => {
    const tooLow = await verifyCartridgeTool.run({ slug: "hello-ghost", timeoutMs: 999 }, CTX);
    expect(tooLow.isError).toBe(true);

    const tooHigh = await verifyCartridgeTool.run({ slug: "hello-ghost", timeoutMs: 120_001 }, CTX);
    expect(tooHigh.isError).toBe(true);
  });
});
