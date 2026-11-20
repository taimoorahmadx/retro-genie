// Source scan of the production files in apps/web/src (design "Testing", R2.8, R4.10, R4.11, R5.8).
// Files are read with import.meta.glob so the test needs no Node types and no DOM.
// Spec: cartridge-format, task 1.8. Requirements 2.8, 4.10, 4.11, 5.8.
import { describe, expect, it } from "vitest";
import stylesCss from "./styles.css?raw";

const sources = import.meta.glob<string>(
  ["./*.ts", "./*.tsx", "!./*.test.ts", "!./*.test.tsx", "!./*.prop.test.ts"],
  { eager: true, query: "?raw", import: "default" },
);
const production = Object.entries(sources);

// Comments may mention a banned name for a good reason, so only code is scanned.
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("size-fns wiring: production files of apps/web/src", () => {
  it("scans a real set of production files", () => {
    const names = production.map(([path]) => path);
    expect(names).toContain("./app.tsx");
    expect(names).toContain("./seed-catalog.ts");
    expect(names.some((name) => name.endsWith(".test.ts"))).toBe(false);
  });

  it("no production file imports @retrogenie/schema/stand-in", () => {
    const offenders = production
      .filter(([, text]) => /@retrogenie\/schema\/stand-in/.test(stripComments(text)))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it("no production file uses innerHTML or dangerouslySetInnerHTML", () => {
    const offenders = production
      .filter(([, text]) => /innerHTML|dangerouslySetInnerHTML/.test(stripComments(text)))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it("the share, shelf, preview, and QR views exist", () => {
    const names = production.map(([path]) => path);
    for (const file of [
      "./share-modal.tsx",
      "./shelf-panel.tsx",
      "./link-sheet.tsx",
      "./qr-canvas.tsx",
    ]) {
      expect(names).toContain(file);
    }
  });
});

// Pixel value of a declaration like `min-height: 44px` inside a CSS block, or null.
function pxOf(block: string, property: string): number | null {
  const match = new RegExp(`(?:^|[;\\s])${property}\\s*:\\s*(\\d+(?:\\.\\d+)?)px`).exec(block);
  return match?.[1] === undefined ? null : Number(match[1]);
}

describe("styles.css: .sheet button touch size (R4.11)", () => {
  const css = stylesCss.replace(/\/\*[\s\S]*?\*\//g, "");
  // Every rule whose selector list holds exactly `.sheet button` (not a longer selector).
  const blocks: string[] = [];
  for (const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (rule[1] ?? "").split(",").map((part) => part.trim().replace(/\s+/g, " "));
    if (selectors.includes(".sheet button")) blocks.push(rule[2] ?? "");
  }

  it("has a .sheet button rule", () => {
    expect(blocks.length).toBeGreaterThan(0);
  });

  it("gives .sheet button a minimum width of at least 44px", () => {
    const widths = blocks.map((block) => pxOf(block, "min-width"));
    expect(Math.max(...widths.map((value) => value ?? 0))).toBeGreaterThanOrEqual(44);
  });

  it("gives .sheet button a minimum height of at least 44px", () => {
    const heights = blocks.map((block) => pxOf(block, "min-height"));
    expect(Math.max(...heights.map((value) => value ?? 0))).toBeGreaterThanOrEqual(44);
  });
});
