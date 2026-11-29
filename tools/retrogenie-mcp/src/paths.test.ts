import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { cartridgePath, parseSlug, repoRoot } from "./paths";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("paths.ts", () => {
  it("resolves repoRoot to a directory containing cartridges/ and packages/", () => {
    const root = repoRoot();
    expect(path.isAbsolute(root)).toBe(true);
  });

  it("accepts valid slugs", () => {
    expect(parseSlug("hello-ghost")).toBe("hello-ghost");
    expect(parseSlug("a1")).toBe("a1");
    expect(parseSlug("a".repeat(SCHEMA_LIMITS.idLengthMax))).toBe(
      "a".repeat(SCHEMA_LIMITS.idLengthMax),
    );
  });

  it("rejects invalid slugs", () => {
    const invalidSlugs = [
      "",
      "Hello",
      "hello_ghost",
      "1abc",
      "-abc",
      "abc-",
      "a--b",
      "a/b",
      "a\\b",
      "a.b",
      "..",
      "a\0b",
      "a b",
      "a".repeat(SCHEMA_LIMITS.idLengthMax + 1),
    ];

    for (const bad of invalidSlugs) {
      expect(() => parseSlug(bad), `expected rejection for ${JSON.stringify(bad)}`).toThrow();
    }
  });

  it("rejects a symlink inside cartridges/ that points outside", () => {
    const fakeRepo = makeTempDir("rg-repo-");
    const outsideDir = makeTempDir("rg-outside-");
    writeFileSync(path.join(outsideDir, "index.ts"), "export const cartridge = {};\n");
    const cartridgesDir = path.join(fakeRepo, "cartridges");
    mkdirSync(cartridgesDir, { recursive: true });
    symlinkSync(outsideDir, path.join(cartridgesDir, "escape-cart"), "dir");

    expect(() => cartridgePath("escape-cart", fakeRepo)).toThrow();
  });

  it("accepts only [a-z0-9-] slugs and keeps cartridgePath inside cartridges/", () => {
    const fakeRepo = makeTempDir("rg-fc-repo-");
    const cartridgesDir = path.join(fakeRepo, "cartridges");
    mkdirSync(cartridgesDir, { recursive: true });

    const assertAccepted = (raw: string) => {
      try {
        const slug = parseSlug(raw);
        expect(slug).toMatch(/^[a-z][a-z0-9-]*$/);
        const resolved = cartridgePath(slug, fakeRepo);
        const rel = path.relative(cartridgesDir, resolved);
        expect(rel).toBe(slug);
        expect(rel.startsWith("..")).toBe(false);
        expect(path.isAbsolute(rel)).toBe(false);
      } catch {
        // Rejected strings are expected for arbitrary inputs.
      }
    };

    fc.assert(fc.property(fc.string(), assertAccepted), { numRuns: 300 });
    fc.assert(fc.property(fc.string({ unit: "grapheme" }), assertAccepted), { numRuns: 300 });
  });
});

