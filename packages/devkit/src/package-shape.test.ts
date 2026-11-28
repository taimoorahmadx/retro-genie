import { readdirSync, readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Paths come from import.meta.url so the test does not depend on the working directory.
const srcDir = fileURLToPath(new URL(".", import.meta.url));
const manifestPath = fileURLToPath(new URL("../package.json", import.meta.url));

type Manifest = {
  name?: string;
  private?: boolean;
  type?: string;
  exports?: Record<string, unknown>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
};

// Read inside each test, so a missing package.json fails every manifest case with its own error.
function readManifest(): Manifest {
  return JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
}

// Test files may read the manifest with Node, so only library sources are scanned.
function librarySources(): { file: string; text: string }[] {
  return readdirSync(srcDir, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .map((file) => ({ file, text: readFileSync(`${srcDir}${file}`, "utf8") }));
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function importSpecifiers(text: string): string[] {
  const code = stripComments(text);
  const found: string[] = [];
  const patterns = [
    /\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of code.matchAll(pattern)) {
      found.push(match[1] as string);
    }
  }
  return found;
}

const NODE_MODULES = new Set(builtinModules.map((name) => name.replace(/^node:/, "")));
const DOM_GLOBALS = [
  "window",
  "document",
  "navigator",
  "self",
  "localStorage",
  "sessionStorage",
  "location",
  "requestAnimationFrame",
  "HTMLElement",
  "AudioContext",
];

describe("packages/devkit manifest shape", () => {
  it("names the package @retrogenie/devkit", () => {
    expect(readManifest().name).toBe("@retrogenie/devkit");
  });

  it("is a private ES module package", () => {
    const manifest = readManifest();
    expect(manifest.private).toBe(true);
    expect(manifest.type).toBe("module");
  });

  it("exports the root entry and ./testing", () => {
    const manifest = readManifest();
    expect(Object.keys(manifest.exports ?? {}).sort()).toEqual([".", "./testing"]);
  });

  it("depends on @retrogenie/console only", () => {
    expect(readManifest().dependencies).toEqual({ "@retrogenie/console": "workspace:*" });
  });

  it("has exactly the four allowed devDependencies", () => {
    const keys = Object.keys(readManifest().devDependencies ?? {}).sort();
    expect(keys).toEqual(
      ["@retrogenie/engines", "@retrogenie/schema", "@types/node", "fast-check"].sort(),
    );
  });

  it("uses workspace:* for the two workspace dev dependencies", () => {
    const dev = readManifest().devDependencies ?? {};
    expect(dev["@retrogenie/engines"]).toBe("workspace:*");
    expect(dev["@retrogenie/schema"]).toBe("workspace:*");
  });

  it("pins every version outside peerDependencies exactly", () => {
    const manifest = readManifest();
    const versions = Object.entries({
      ...manifest.dependencies,
      ...manifest.devDependencies,
    });
    expect(versions.length).toBeGreaterThan(0);
    for (const [name, version] of versions) {
      expect(version, `${name} must not use ^ or ~`).not.toMatch(/^[\^~]/);
      if (version !== "workspace:*") {
        expect(version, `${name} must be an exact version`).toMatch(/^\d+\.\d+\.\d+$/);
      }
    }
  });

  it("keeps fast-check an optional-range peer only, not a dependency", () => {
    const manifest = readManifest();
    expect(manifest.dependencies?.["fast-check"]).toBeUndefined();
    expect(manifest.peerDependencies?.["fast-check"]).toBeDefined();
  });
});

describe("packages/devkit src purity", () => {
  it("imports no Node module in library sources", () => {
    for (const { file, text } of librarySources()) {
      for (const specifier of importSpecifiers(text)) {
        const bare = specifier.replace(/^node:/, "");
        const root = bare.split("/")[0] as string;
        expect(
          specifier.startsWith("node:") || NODE_MODULES.has(bare) || NODE_MODULES.has(root),
          `${file} imports Node module ${specifier}`,
        ).toBe(false);
      }
    }
  });

  function stripCommentsAndStrings(text: string): string {
    return stripComments(text)
      .replace(/"(?:\\.|[^"\\])*"/g, '""')
      .replace(/'(?:\\.|[^'\\])*'/g, "''")
      .replace(/`(?:\\.|[^`\\])*`/g, "``");
  }

function stripCommentsAndStrings(text: string): string {
  return stripComments(text)
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/`(?:\\.|[^`\\])*`/g, "``");
}

  it("uses no DOM global in library sources", () => {
    for (const { file, text } of librarySources()) {
      const code = stripCommentsAndStrings(text);
      for (const name of DOM_GLOBALS) {
        expect(new RegExp(`\\b${name}\\b`).test(code), `${file} uses DOM global ${name}`).toBe(
          false,
        );
      }
    }
  });
});
