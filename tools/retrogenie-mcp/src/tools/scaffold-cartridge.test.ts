import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { afterEach, describe, expect, it } from "vitest";
import { verifyCartridge } from "../verify/core";
import { scaffoldCartridge, scaffoldCartridgeTool } from "./scaffold-cartridge";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("../../../..", import.meta.url)));
const CTX = { repoRoot: REPO_ROOT };

const createdSlugs: string[] = [];

function trackSlug(slug: string): string {
  createdSlugs.push(slug);
  return slug;
}

afterEach(() => {
  while (createdSlugs.length > 0) {
    const slug = createdSlugs.pop();
    if (slug) {
      rmSync(path.join(REPO_ROOT, "cartridges", slug), { recursive: true, force: true });
    }
  }
});

describe("scaffold_cartridge tool", () => {
  it("creates the hello-ghost file set with three casings replaced and passes verifyCartridge", async () => {
    const slug = trackSlug("temp-scaffold-test");
    const targetDir = path.join(REPO_ROOT, "cartridges", slug);
    rmSync(targetDir, { recursive: true, force: true });

    const res = await scaffoldCartridgeTool.run({ slug }, CTX);
    expect(res.isError).not.toBe(true);

    const payload = JSON.parse((res.content[0] as { type: "text"; text: string }).text) as {
      created: string[];
    };

    const templateFiles = readdirSync(path.join(REPO_ROOT, "cartridges", "hello-ghost"), {
      withFileTypes: true,
    })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort();

    const actualFiles = readdirSync(targetDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort();

    expect(actualFiles).toEqual(templateFiles);
    expect(payload.created).toEqual(templateFiles.map((file) => `cartridges/${slug}/${file}`));

    const readme = readFileSync(path.join(targetDir, "README.md"), "utf8");
    expect(readme).toContain(`# ${slug}`);
    expect(readme).toContain(`?cart=${slug}`);
    expect(readme).not.toContain("hello-ghost");

    const indexTs = readFileSync(path.join(targetDir, "index.ts"), "utf8");
    expect(indexTs).toContain("Temp Scaffold Test");

    const verifyRes = await verifyCartridge(slug, { static: true });
    expect(verifyRes.ok).toBe(true);
    for (const check of verifyRes.checks) {
      expect(check.status).toBe("pass");
    }
  }, 60_000);

  it("replaces HelloGhost with PascalCase when present in template", async () => {
    const slug = trackSlug("temp-pascal-case");
    const targetDir = path.join(REPO_ROOT, "cartridges", slug);
    rmSync(targetDir, { recursive: true, force: true });

    const res = await scaffoldCartridgeTool.run({ slug, title: "Custom Title" }, CTX);
    expect(res.isError).not.toBe(true);

    const indexTs = readFileSync(path.join(targetDir, "index.ts"), "utf8");
    expect(indexTs).toContain('title: "Custom Title"');

    const artTs = readFileSync(path.join(targetDir, "art.ts"), "utf8");
    expect(artTs).toContain(slug);
    expect(artTs).not.toContain("hello-ghost");
    expect(artTs).not.toContain("HelloGhost");
  });

  it("writes to a temp folder first and leaves no folder on a simulated write failure", async () => {
    const slug = trackSlug("temp-write-fail");
    const cartridgesDir = path.join(REPO_ROOT, "cartridges");
    const targetDir = path.join(cartridgesDir, slug);
    rmSync(targetDir, { recursive: true, force: true });

    const beforeEntries = new Set(readdirSync(cartridgesDir));

    let writes = 0;
    const res = await scaffoldCartridge({ slug }, CTX, {
      writeFile(filePath, content) {
        writes += 1;
        if (writes === 2) {
          throw new Error(`Simulated disk full writing ${filePath}`);
        }
        return content.length;
      },
    });

    expect(res.isError).toBe(true);
    const text = (res.content[0] as { type: "text"; text: string }).text;
    expect(text).toContain("Simulated disk full");
    expect(existsSync(targetDir)).toBe(false);

    const afterEntries = new Set(readdirSync(cartridgesDir));
    expect(afterEntries).toEqual(beforeEntries);
  });

  it("rejects bad slugs without creating anything", async () => {
    const badSlugs = [
      "NotKebab",
      "has_underscore",
      "has/slash",
      "../escape",
      "a".repeat(SCHEMA_LIMITS.idLengthMax + 1),
    ];

    for (const slug of badSlugs) {
      const res = await scaffoldCartridgeTool.run({ slug }, CTX);
      expect(res.isError).toBe(true);
      const text = (res.content[0] as { type: "text"; text: string }).text;
      expect(text.length).toBeGreaterThan(0);
    }

    expect(existsSync(path.join(REPO_ROOT, "cartridges", "NotKebab"))).toBe(false);
    expect(existsSync(path.join(REPO_ROOT, "cartridges", "has_underscore"))).toBe(false);
  });

  it("rejects an existing cartridge folder without modifying it", async () => {
    const slug = trackSlug("temp-existing");
    const targetDir = path.join(REPO_ROOT, "cartridges", slug);
    mkdirSync(targetDir, { recursive: true });

    const res = await scaffoldCartridgeTool.run({ slug }, CTX);
    expect(res.isError).toBe(true);
    const text = (res.content[0] as { type: "text"; text: string }).text;
    expect(text.toLowerCase()).toContain("exist");
    expect(readdirSync(targetDir)).toEqual([]);
  });

  it("rejects a title over titleLengthMax characters without creating anything", async () => {
    const slug = trackSlug("temp-long-title");
    const targetDir = path.join(REPO_ROOT, "cartridges", slug);
    rmSync(targetDir, { recursive: true, force: true });

    const longTitle = "A".repeat(SCHEMA_LIMITS.titleLengthMax + 1);
    const res = await scaffoldCartridgeTool.run({ slug, title: longTitle }, CTX);
    expect(res.isError).toBe(true);
    const text = (res.content[0] as { type: "text"; text: string }).text;
    expect(text).toContain(String(SCHEMA_LIMITS.titleLengthMax));
    expect(existsSync(targetDir)).toBe(false);
  });
});

