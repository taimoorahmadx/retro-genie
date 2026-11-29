import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const manifestPath = fileURLToPath(new URL("../package.json", import.meta.url));
const schemaManifestPath = fileURLToPath(
  new URL("../../../packages/schema/package.json", import.meta.url),
);
const launcherPath = fileURLToPath(new URL("../bin/retrogenie-mcp.mjs", import.meta.url));

type Manifest = {
  name?: string;
  private?: boolean;
  type?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function readManifest(): Manifest {
  return JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
}

function readSchemaZodVersion(): string {
  const schemaManifest = JSON.parse(readFileSync(schemaManifestPath, "utf8")) as Manifest;
  return schemaManifest.dependencies?.zod ?? "";
}

const EXPECTED_DEPENDENCIES: Record<string, string> = {
  "@modelcontextprotocol/sdk": "1.32.2",
  "@retrogenie/cartridge": "workspace:*",
  "@retrogenie/console": "workspace:*",
  "@retrogenie/devkit": "workspace:*",
  "@retrogenie/engines": "workspace:*",
  "@retrogenie/schema": "workspace:*",
  "@types/node": "26.6.6",
  "fast-check": "4.10.2",
  tsx: "4.23.15",
  zod: "4.6.7",
};

describe("tools/retrogenie-mcp manifest and launcher", () => {
  it("is a private ES module package with test and typecheck scripts", () => {
    const manifest = readManifest();
    expect(manifest.private).toBe(true);
    expect(manifest.type).toBe("module");
    expect(manifest.scripts?.test).toBe("vitest run");
    expect(manifest.scripts?.typecheck).toBe("tsc -p tsconfig.json");
  });

  it("pins every dependency to the exact D-117/D-118 version with no extra dependencies", () => {
    const manifest = readManifest();
    expect(manifest.devDependencies ?? {}).toEqual({});
    expect(manifest.dependencies).toEqual(EXPECTED_DEPENDENCIES);
    expect(manifest.dependencies?.zod).toBe(readSchemaZodVersion());

    for (const [pkg, version] of Object.entries(manifest.dependencies ?? {})) {
      if (pkg.startsWith("@retrogenie/")) {
        expect(version).toBe("workspace:*");
      } else {
        expect(version).toMatch(/^\d+\.\d+\.\d+$/);
      }
    }
  });

  it("has a launcher script that registers tsx, imports server.ts, and contains no absolute path", () => {
    expect(existsSync(launcherPath)).toBe(true);
    const source = readFileSync(launcherPath, "utf8");
    expect(source).toContain("tsx/esm/api");
    expect(source).toContain("import.meta.url");
    expect(source).toContain("src/server.ts");
    // No machine-specific absolute filesystem paths
    expect(source).not.toMatch(/\/(?:home|Users|root|tmp|var|opt|etc)\//);
    expect(source).not.toMatch(/[A-Za-z]:\\/);
  });
});

