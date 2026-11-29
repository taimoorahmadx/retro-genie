import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bootCartridgeTool } from "./boot-cartridge";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("../../../..", import.meta.url)));
const CTX = { repoRoot: REPO_ROOT };

describe("boot_cartridge tool", () => {
  it("is deterministic for the same templateId, seed, and frames", async () => {
    const parsed = bootCartridgeTool.input.parse({
      templateId: "candy-muncher",
      frames: 120,
      seed: 7,
    });
    const first = await bootCartridgeTool.run(parsed, CTX);
    const second = await bootCartridgeTool.run(parsed, CTX);

    expect(first.isError).not.toBe(true);
    expect(second.isError).not.toBe(true);

    const a = JSON.parse((first.content[0] as { type: "text"; text: string }).text);
    const b = JSON.parse((second.content[0] as { type: "text"; text: string }).text);
    expect(a.frames).toBe(120);
    expect(a.finalHash).toBe(b.finalHash);
    expect(["playing", "win", "lose"]).toContain(a.outcome);
  });

  it("honors script input and seed differences", async () => {
    const idle = await bootCartridgeTool.run(
      bootCartridgeTool.input.parse({
        templateId: "candy-muncher",
        frames: 90,
        seed: 1,
        script: "wait 90",
      }),
      CTX,
    );
    const moving = await bootCartridgeTool.run(
      bootCartridgeTool.input.parse({
        templateId: "candy-muncher",
        frames: 90,
        seed: 1,
        script: "hold right 90",
      }),
      CTX,
    );
    const otherSeed = await bootCartridgeTool.run(
      bootCartridgeTool.input.parse({
        templateId: "candy-muncher",
        frames: 90,
        seed: 42,
        script: "wait 90",
      }),
      CTX,
    );

    const idleHash = JSON.parse((idle.content[0] as { type: "text"; text: string }).text).finalHash;
    const movingHash = JSON.parse(
      (moving.content[0] as { type: "text"; text: string }).text,
    ).finalHash;
    const seedHash = JSON.parse(
      (otherSeed.content[0] as { type: "text"; text: string }).text,
    ).finalHash;

    expect(movingHash).not.toBe(idleHash);
    expect(seedHash).not.toBe(idleHash);
  });

  it("rejects frames out of range and bad templateId", async () => {
    expect(
      bootCartridgeTool.input.safeParse({ templateId: "candy-muncher", frames: 0 }).success,
    ).toBe(false);
    expect(
      bootCartridgeTool.input.safeParse({ templateId: "candy-muncher", frames: 36_001 }).success,
    ).toBe(false);

    const badPath = await bootCartridgeTool.run(
      bootCartridgeTool.input.parse({ templateId: "../nope", frames: 10 }),
      CTX,
    );
    expect(badPath.isError).toBe(true);
  });
});

