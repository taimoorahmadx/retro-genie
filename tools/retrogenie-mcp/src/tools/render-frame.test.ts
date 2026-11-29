import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cartridgeSizeFns } from "@retrogenie/cartridge";
import { DEFAULT_PALETTE_ID, PALETTES, toRgba } from "@retrogenie/console";
import { createGame, renderGame } from "@retrogenie/engines";
import { SCHEMA_LIMITS, validateRecipe } from "@retrogenie/schema";
import { describe, expect, it } from "vitest";
import { decodePng } from "../png-decode";
import { renderFrameTool } from "./render-frame";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("../../../..", import.meta.url)));
const CTX = { repoRoot: REPO_ROOT };

describe("render_frame tool", () => {
  it("returns a PNG image block that decodes to the rendered frame plus an ASCII text block", async () => {
    const res = await renderFrameTool.run(
      renderFrameTool.input.parse({
        templateId: "candy-muncher",
        frame: 0,
        seed: 1,
        scale: 1,
        asciiMode: "half",
      }),
      CTX,
    );

    expect(res.isError).not.toBe(true);
    expect(res.content).toHaveLength(2);

    const imageBlock = res.content[0];
    const textBlock = res.content[1];
    expect(imageBlock?.type).toBe("image");
    expect(textBlock?.type).toBe("text");
    if (imageBlock?.type !== "image" || textBlock?.type !== "text") return;

    expect(imageBlock.mimeType).toBe("image/png");
    const pngBytes = new Uint8Array(Buffer.from(imageBlock.data, "base64"));
    const decoded = decodePng(pngBytes);

    const raw = JSON.parse(
      readFileSync(path.join(REPO_ROOT, "templates", "shelf", "candy-muncher.json"), "utf8"),
    );
    const checked = validateRecipe(raw, {
      catalog: [],
      limits: SCHEMA_LIMITS,
      sizeFns: cartridgeSizeFns,
    });
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;

    const fb = renderGame(createGame(checked.value, 1));
    const palette =
      PALETTES.find((p) => p.id === checked.value.skin.palette) ??
      PALETTES.find((p) => p.id === DEFAULT_PALETTE_ID) ??
      PALETTES[0];
    expect(palette).toBeDefined();
    if (!palette) return;

    const expected = toRgba(fb, palette.colors);
    expect(Buffer.from(decoded.rgba).equals(Buffer.from(expected))).toBe(true);

    const lines = textBlock.text.trimEnd().split("\n");
    expect(lines).toHaveLength(72);
    expect(lines[0]).toHaveLength(80);
  });

  it("rejects frame above maximum and templateId with slashes or ..", async () => {
    expect(
      renderFrameTool.input.safeParse({ templateId: "candy-muncher", frame: 36_001 }).success,
    ).toBe(false);

    const badRes = await renderFrameTool.run(
      renderFrameTool.input.parse({ templateId: "shelf/candy-muncher", frame: 0 }),
      CTX,
    );
    expect(badRes.isError).toBe(true);
  });
});
