import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LIMITS, PALETTES, toRgba } from "@retrogenie/console";
import { afterEach, describe, expect, it } from "vitest";
import { decodePng } from "../png-decode";
import { loadCartridge } from "../verify/load";
import { renderPreview, renderPreviewTool } from "./render-preview";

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

function extractBlocks(res: Awaited<ReturnType<typeof renderPreviewTool.run>>) {
  expect(res.isError).not.toBe(true);
  const image = res.content[0] as { type: "image"; data: string; mimeType: string };
  const text = res.content[1] as { type: "text"; text: string };
  expect(image.type).toBe("image");
  expect(image.mimeType).toBe("image/png");
  expect(text.type).toBe("text");
  return {
    pngBytes: new Uint8Array(Buffer.from(image.data, "base64")),
    ascii: text.text,
  };
}

describe("render_preview tool", () => {
  it("renders hello-ghost at frame 0 deterministically across two runs", async () => {
    const first = extractBlocks(
      await renderPreviewTool.run({ slug: "hello-ghost", frame: 0 }, CTX),
    );
    const second = extractBlocks(
      await renderPreviewTool.run({ slug: "hello-ghost", frame: 0 }, CTX),
    );

    expect(Buffer.from(first.pngBytes).equals(Buffer.from(second.pngBytes))).toBe(true);
    expect(first.ascii).toBe(second.ascii);
  }, 20_000);

  it("produces a different frame 60 when given an input script", async () => {
    const idle = extractBlocks(
      await renderPreviewTool.run({ slug: "hello-ghost", frame: 60 }, CTX),
    );
    const moved = extractBlocks(
      await renderPreviewTool.run(
        { slug: "hello-ghost", frame: 60, script: "hold right 40\nwait 20" },
        CTX,
      ),
    );

    expect(Buffer.from(idle.pngBytes).equals(Buffer.from(moved.pngBytes))).toBe(false);
    expect(moved.ascii).not.toBe(idle.ascii);
  }, 20_000);

  it("decodes at scale 1 to toRgba of the framebuffer", async () => {
    const { pngBytes } = extractBlocks(
      await renderPreviewTool.run({ slug: "hello-ghost", frame: 0, scale: 1 }, CTX),
    );
    const decoded = decodePng(pngBytes);
    expect(decoded.width).toBe(LIMITS.screenWidth);
    expect(decoded.height).toBe(LIMITS.screenHeight);

    const loaded = await loadCartridge(path.join(REPO_ROOT, "cartridges", "hello-ghost"));
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;
    const fb = loaded.cartridge.simulation.render(loaded.cartridge.initial(1));
    const palette = PALETTES.find((p) => p.id === loaded.cartridge.paletteId);
    expect(palette).toBeDefined();
    if (palette) {
      const expected = toRgba(fb, palette.colors);
      expect(decoded.rgba.length).toBe(expected.length);
      let firstMismatch = -1;
      for (let i = 0; i < expected.length; i += 1) {
        if (decoded.rgba[i] !== expected[i]) {
          firstMismatch = i;
          break;
        }
      }
      expect(firstMismatch).toBe(-1);
    }
  }, 20_000);

  it("renders a 480 by 432 image at scale 3", async () => {
    const { pngBytes } = extractBlocks(
      await renderPreviewTool.run({ slug: "hello-ghost", frame: 0, scale: 3 }, CTX),
    );
    const decoded = decodePng(pngBytes);
    expect(decoded.width).toBe(480);
    expect(decoded.height).toBe(432);
  }, 20_000);

  it("rejects negative, fractional, and over-max frames without rendering", async () => {
    for (const badFrame of [-1, 1.5, 36_001]) {
      const res = await renderPreviewTool.run({ slug: "hello-ghost", frame: badFrame }, CTX);
      expect(res.isError).toBe(true);
      expect(res.content).toHaveLength(1);
      expect(res.content[0]?.type).toBe("text");
    }
  });

  it("reports line and column on a script syntax error", async () => {
    const res = await renderPreviewTool.run(
      { slug: "hello-ghost", frame: 10, script: "wait 5\nbogus_command 10" },
      CTX,
    );
    expect(res.isError).toBe(true);
    const text = (res.content[0] as { type: "text"; text: string }).text;
    expect(text).toContain("2");
    expect(text).toContain("1");
  });

  it("kills a cartridge that loops forever and returns a tool error", async () => {
    const slug = createTempCartridge(
      "temp-preview-hang",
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

    const res = await renderPreview({ slug, frame: 1 }, CTX, { timeoutMs: 400 });
    expect(res.isError).toBe(true);
    const text = (res.content[0] as { type: "text"; text: string }).text;
    expect(text.toLowerCase()).toContain("timed out");
  }, 15_000);

  it("reports frame N when a cartridge throws at frame N", async () => {
    const slug = createTempCartridge(
      "temp-preview-throw",
      `import { createFramebuffer, DEFAULT_PALETTE_ID } from "@retrogenie/console";
import { defineCartridge } from "@retrogenie/devkit";
export const cartridge = defineCartridge({
  title: "THROW",
  paletteId: DEFAULT_PALETTE_ID,
  initial: () => ({ frame: 0 }),
  simulation: {
    step: (s: { frame: number }) => {
      if (s.frame === 5) throw new Error("boom");
      return { state: { frame: s.frame + 1 }, audio: [] };
    },
    render: () => createFramebuffer(),
    hash: (s: { frame: number }) => s.frame,
  },
});
`,
    );

    const res = await renderPreviewTool.run({ slug, frame: 10 }, CTX);
    expect(res.isError).toBe(true);
    const text = (res.content[0] as { type: "text"; text: string }).text;
    expect(text).toContain("5");
    expect(text).toContain("boom");
  }, 15_000);
});
