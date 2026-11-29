// Spec dev-kit, task 6.1: repo health test for code cartridges (R12.2, R12.3, R12.7).
// Every folder in cartridges/ must pass the Verify_Core, the folder list must match
// EXPECTED_CARTRIDGES, and every showcase cartridge must document what the Arcade engine
// cannot do and use original names. Each showcase build task adds its slug to both lists,
// so this file fails until that cartridge exists.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { verifyCartridge } from "../tools/retrogenie-mcp/src/verify/core";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cartridgesDir = join(repoRoot, "cartridges");

/** Every cartridge that must exist under cartridges/. Add a slug when its build task starts. */
const EXPECTED_CARTRIDGES: readonly string[] = ["hello-ghost", "moon-drifter"];

/** Showcase cartridges built through the installed Power (R12.1). */
const SHOWCASE: readonly string[] = ["moon-drifter"];

const SHOWCASE_HEADING = "## Beyond the Arcade engine";

// Folders that are not cartridges: dependencies, lint fixtures, and dot folders.
const NON_CARTRIDGE_FOLDERS: readonly string[] = ["node_modules", "lint-fixtures"];

// Names from the original-content rule (R12.6, art-style.md). Matched as whole words,
// case-insensitive. This is a name list, not a similarity check, so a human still reviews lookalikes.
const NINTENDO_NAMES: readonly string[] = [
  "nintendo",
  "game boy",
  "gameboy",
  "mario",
  "luigi",
  "zelda",
  "pokemon",
  "pok\u00e9mon",
  "pikachu",
  "kirby",
  "metroid",
  "samus",
  "yoshi",
  "bowser",
  "donkey kong",
  "super smash",
];

function listCartridgeFolders(): string[] {
  return readdirSync(cartridgesDir)
    .filter((name) => !name.startsWith(".") && !NON_CARTRIDGE_FOLDERS.includes(name))
    .filter((name) => statSync(join(cartridgesDir, name)).isDirectory())
    .sort();
}

/** Returns the banned names found in `text`, each once, in list order. */
function findNintendoNames(text: string): string[] {
  const lower = text.toLowerCase();
  return NINTENDO_NAMES.filter((name) => {
    const pattern = new RegExp(`(^|[^a-z0-9])${name.replace(/ /g, "[ _-]?")}($|[^a-z0-9])`);
    return pattern.test(lower);
  });
}

/** Source and doc files of one cartridge, as paths relative to the cartridge folder. */
function listCartridgeTextFiles(slug: string, sub = ""): string[] {
  const dir = join(cartridgesDir, slug, sub);
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) {
      continue;
    }
    const rel = sub === "" ? entry.name : join(sub, entry.name);
    if (entry.isDirectory()) {
      files.push(...listCartridgeTextFiles(slug, rel));
    } else if (/\.(ts|tsx|md|json|txt)$/.test(entry.name)) {
      files.push(rel);
    }
  }
  return files.sort();
}

function readReadme(slug: string): string {
  const readmePath = join(cartridgesDir, slug, "README.md");
  expect(existsSync(readmePath), `${slug} has a README.md`).toBe(true);
  return readFileSync(readmePath, "utf8");
}

/** The text under the showcase heading, up to the next heading of the same or higher level. */
function showcaseSection(readme: string): string | null {
  const lines = readme.split("\n");
  const start = lines.findIndex((line) => line.trim() === SHOWCASE_HEADING);
  if (start === -1) {
    return null;
  }
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(line)) {
      break;
    }
    body.push(line);
  }
  return body.join("\n").trim();
}

describe("cartridge health (task 6.1)", () => {
  it("every EXPECTED_CARTRIDGES slug exists (new cartridges may be added freely, R12.7)", () => {
    expect(listCartridgeFolders()).toEqual(expect.arrayContaining([...EXPECTED_CARTRIDGES]));
  });

  it("every showcase slug is also an expected cartridge", () => {
    for (const slug of SHOWCASE) {
      expect(EXPECTED_CARTRIDGES, `${slug} is in EXPECTED_CARTRIDGES`).toContain(slug);
    }
  });

  describe("Verify_Core on every cartridge folder (R12.2, R12.7)", () => {
    // Static checks are off: the repo-wide typecheck and lint already cover them.
    for (const slug of listCartridgeFolders()) {
      it(`${slug} passes verifyCartridge with no failed check`, async () => {
        const result = await verifyCartridge(slug, { static: false });
        const failed = result.checks.filter((check) => check.status === "fail");
        expect(failed, JSON.stringify(failed, null, 2)).toEqual([]);
        expect(result.ok).toBe(true);
      }, 60_000);
    }
  });

  describe("name list detector", () => {
    it("catches Nintendo names as whole words, in any case", () => {
      expect(findNintendoNames("A hero named Mario jumps")).toEqual(["mario"]);
      expect(findNintendoNames("GAME BOY style, by Nintendo")).toEqual(["nintendo", "game boy"]);
      expect(findNintendoNames("a pok\u00e9mon trainer")).toEqual(["pok\u00e9mon"]);
    });

    it("lets original names through", () => {
      expect(findNintendoNames("Moon Drifter flies past the candle moon")).toEqual([]);
      expect(findNintendoNames("a marionette and a yoshimitsu")).toEqual([]);
    });
  });

  describe("showcase cartridges (R12.3, R12.6)", () => {
    it("SHOWCASE starts empty or holds only slugs that exist", () => {
      for (const slug of SHOWCASE) {
        expect(existsSync(join(cartridgesDir, slug)), `${slug} exists`).toBe(true);
      }
    });

    for (const slug of SHOWCASE) {
      it(`${slug} README has the heading "${SHOWCASE_HEADING}" with text under it`, () => {
        const section = showcaseSection(readReadme(slug));
        expect(section, `${slug} README has the heading ${SHOWCASE_HEADING}`).not.toBeNull();
        expect(section ?? "", `${slug} names its mechanic under the heading`).not.toBe("");
      });

      it(`${slug} art, text, and names contain no Nintendo names`, () => {
        for (const file of listCartridgeTextFiles(slug)) {
          const text = readFileSync(join(cartridgesDir, slug, file), "utf8");
          expect(findNintendoNames(text), `${slug}/${file} contains a Nintendo name`).toEqual([]);
          expect(
            findNintendoNames(file),
            `${slug}/${file} has a Nintendo name in its file name`,
          ).toEqual([]);
        }
        expect(findNintendoNames(slug), `${slug} slug`).toEqual([]);
      });
    }
  });
});
