// Spec dev-kit, task 3.1: cartridges workspace, tsconfig, and root typecheck filter.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function readText(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), "utf8");
}

function readJson<T>(relativePath: string): T {
  return JSON.parse(readText(relativePath)) as T;
}

describe("cartridges workspace (task 3.1)", () => {
  it("lists cartridges in pnpm-workspace.yaml", () => {
    const yaml = readText("pnpm-workspace.yaml");
    expect(yaml).toMatch(/^\s*-\s*"?cartridges"?\s*$/m);
  });

  it("configures cartridges/package.json with only console and devkit dependencies", () => {
    const pkg = readJson<{
      private?: boolean;
      scripts?: Record<string, string>;
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
    }>("cartridges/package.json");

    expect(pkg.private).toBe(true);
    expect(pkg.dependencies).toEqual({
      "@retrogenie/console": "workspace:*",
      "@retrogenie/devkit": "workspace:*",
    });
    expect(pkg.devDependencies).toBeUndefined();
    expect(pkg.peerDependencies).toBeUndefined();
    expect(pkg.scripts?.typecheck).toBe("tsc -p tsconfig.json");
  });

  it("configures cartridges/tsconfig.json without Node types", () => {
    const tsconfig = readJson<{
      extends?: string;
      compilerOptions?: {
        resolveJsonModule?: boolean;
        types?: string[];
      };
      include?: string[];
    }>("cartridges/tsconfig.json");

    expect(tsconfig.extends).toBe("../tsconfig.base.json");
    expect(tsconfig.compilerOptions?.resolveJsonModule).toBe(true);
    expect(tsconfig.compilerOptions?.types).toBeUndefined();
    expect(tsconfig.include).toEqual(["./*/**/*.ts"]);
  });

  it('adds --filter "./cartridges" to root package.json typecheck', () => {
    const rootPkg = readJson<{
      scripts?: Record<string, string>;
    }>("package.json");

    expect(rootPkg.scripts?.typecheck).toContain('--filter "./cartridges"');
  });
});
