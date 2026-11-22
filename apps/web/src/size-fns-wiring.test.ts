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

// Spec: arcade-shelf, task 4.5. Requirements 4.1, 4.2, 5.1, 5.2, 5.3, 5.4, 6.2, 6.5, 7.6; design C7, C8, C9.
// The rest of the wiring is the manual checklist of task 6.1.
describe("arcade shelf wiring: production files of apps/web/src", () => {
  const code = (name: string): string => {
    const entry = production.find(([path]) => path === name);
    return stripComments(entry?.[1] ?? "");
  };
  const app = code("./app.tsx");

  // The JSX element that starts at `<Tag` and ends at the first `/>` after it.
  const element = (text: string, tag: string): string => {
    const start = text.indexOf(`<${tag}`);
    if (start < 0) return "";
    const end = text.indexOf("/>", start);
    return end < 0 ? text.slice(start) : text.slice(start, end + 2);
  };

  it("only app.tsx and seed-catalog.ts mention loadPatternCatalog (R4.1, R7.6)", () => {
    const offenders = production
      .filter(([path]) => path !== "./app.tsx" && path !== "./seed-catalog.ts")
      .filter(([, text]) => /loadPatternCatalog/.test(stripComments(text)))
      .map(([path]) => path);
    expect(offenders).toEqual([]);
  });

  it("app.tsx feeds the pattern catalog and the shelf templates to the edit context only (R7.6, D-109)", () => {
    expect(app).toMatch(
      /catalog\s*:\s*\[\s*\.\.\.\s*loadPatternCatalog\(\)\s*,\s*\.\.\.\s*loadShelfTemplates\(\)\s*\]/,
    );
    expect(app.match(/loadPatternCatalog/g)?.length).toBeGreaterThanOrEqual(1);
    expect(app.match(/loadShelfTemplates/g)?.length).toBeGreaterThanOrEqual(1);
  });

  it("the rack gets only the shipped seeds and no pattern (R4.1, R7.6)", () => {
    const rack = element(app, "CartridgeRack");
    expect(rack).not.toBe("");
    expect(rack).toMatch(/seeds=\{catalog\.seeds\}/);
    expect(rack).not.toMatch(/pattern/i);
  });

  it("no rack, shelf, or picker file names a pattern (R7.6)", () => {
    for (const file of ["./cartridge-rack.tsx", "./shelf-panel.tsx", "./link-sheet.tsx"]) {
      expect(code(file)).not.toMatch(/pattern/i);
    }
  });

  it("the genie drawer falls back to the default pattern recipe (D-103)", () => {
    expect(element(app, "GenieDrawer")).toMatch(/activeRecipe\s*\?\?\s*defaultPatternRecipe/);
  });

  it("the asleep line only guards the play view (R4.2, C8)", () => {
    const at = app.indexOf("asleep");
    expect(at).toBeGreaterThan(-1);
    const guardStart = app.lastIndexOf("if (", at);
    expect(guardStart).toBeGreaterThan(-1);
    expect(app.slice(guardStart, at)).toMatch(/view/);
  });

  it("app.tsx passes findSeed to openLink through the link deps (R6.2, R6.5)", () => {
    const depsAt = app.indexOf("windowLinkDeps =");
    const firstCall = app.indexOf("openLink(windowLinkDeps");
    expect(depsAt).toBeGreaterThan(-1);
    expect(firstCall).toBeGreaterThan(depsAt);
    expect(app.slice(depsAt, firstCall)).toMatch(/findSeed/);
    const calls = [...app.matchAll(/openLink\(([^;]*?)\);/g)];
    expect(calls.length).toBeGreaterThan(0);
    for (const call of calls) {
      expect(call[1]).toMatch(/windowLinkDeps\(\)/);
    }
  });

  it("app.tsx builds findSeed and seedIdFor once, outside the component (C9)", () => {
    const componentAt = app.search(/function\s+App\b|const\s+App\b/);
    expect(componentAt).toBeGreaterThan(-1);
    const before = app.slice(0, componentAt);
    expect(before).toMatch(/findSeed/);
    expect(before).toMatch(/seedIdFor/);
  });

  it("the share modal gets seedIdFor from app.tsx and uses it (R5.1, R5.2, R5.4)", () => {
    expect(element(app, "ShareModal")).toMatch(/seedIdFor/);
    const modal = code("./share-modal.tsx");
    expect(modal).toMatch(/seedIdFor\??:/);
    expect(modal).toMatch(/buildShareView/);
  });

  it("the rack shows the not-play-tested badge and the asleep line (R4.2, R5.3)", () => {
    const rack = code("./cartridge-rack.tsx");
    expect(rack).toMatch(/NOT_PLAYTESTED/);
    expect(rack).toMatch(/\.shipped/);
    expect(rack).toMatch(/ARCADE_ASLEEP/);
    expect(rack).toMatch(/seeds\.length/);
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
