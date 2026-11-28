import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

interface BiomeOverride {
  includes?: string[];
  plugins?: string[];
  linter?: {
    rules?: {
      style?: {
        noRestrictedGlobals?: {
          level?: string;
          options?: {
            deniedGlobals?: Record<string, string>;
          };
        };
        noRestrictedImports?:
          | string
          | {
              level?: string;
              options?: {
                patterns?: Array<{
                  group?: string[];
                  message?: string;
                }>;
              };
            };
      };
    };
  };
}

interface BiomeConfig {
  overrides?: BiomeOverride[];
}

function readBiomeConfig(): BiomeConfig {
  const raw = readFileSync(resolve(rootDir, "biome.json"), "utf8");
  return JSON.parse(raw) as BiomeConfig;
}

const CLOCK_AND_RANDOM_GLOBALS = [
  "Date",
  "performance",
  "setTimeout",
  "setInterval",
  "requestAnimationFrame",
  "crypto",
];

const DOM_AND_NODE_GLOBALS = [
  "window",
  "document",
  "navigator",
  "self",
  "localStorage",
  "process",
  "Buffer",
  "require",
  "global",
];

describe("Task 3.3: determinism lint covers cartridges and devkit", () => {
  it("includes cartridges/** and packages/devkit/src/** in the determinism plugin override", () => {
    const config = readBiomeConfig();
    const determinismOverride = config.overrides?.find((entry) =>
      entry.plugins?.includes("./biome-plugins/determinism.grit"),
    );
    expect(determinismOverride).toBeDefined();
    expect(determinismOverride?.includes).toContain("cartridges/**");
    expect(determinismOverride?.includes).toContain("packages/devkit/src/**");
  });

  it("denies clock, random, DOM, and Node globals and Node imports in cartridges/** and packages/devkit/src/**", () => {
    const config = readBiomeConfig();
    const devkitOverride = config.overrides?.find(
      (entry) =>
        entry.includes?.includes("cartridges/**") &&
        entry.includes?.includes("packages/devkit/src/**") &&
        !entry.plugins?.includes("./biome-plugins/determinism.grit"),
    );
    expect(devkitOverride).toBeDefined();

    const deniedGlobals =
      devkitOverride?.linter?.rules?.style?.noRestrictedGlobals?.options?.deniedGlobals ?? {};
    for (const name of [...CLOCK_AND_RANDOM_GLOBALS, ...DOM_AND_NODE_GLOBALS]) {
      expect(deniedGlobals).toHaveProperty(name);
    }

    const restrictedImports = devkitOverride?.linter?.rules?.style?.noRestrictedImports;
    expect(typeof restrictedImports).toBe("object");
    if (typeof restrictedImports === "object" && restrictedImports !== null) {
      expect(restrictedImports.level).toBe("error");
      const groups = restrictedImports.options?.patterns?.flatMap((p) => p.group ?? []) ?? [];
      expect(groups).toContain("node:*");
      expect(groups).toContain("fs");
      expect(groups).toContain("fs/*");
    }
  });

  it("relaxes Node bans in cartridge and devkit test files while keeping clock and random bans", () => {
    const config = readBiomeConfig();
    const testOverride = config.overrides?.find(
      (entry) =>
        entry.includes?.includes("cartridges/**/*.test.ts") &&
        entry.includes?.includes("packages/devkit/src/**/*.test.ts"),
    );
    expect(testOverride).toBeDefined();
    expect(testOverride?.linter?.rules?.style?.noRestrictedImports).toBe("off");

    const deniedGlobals =
      testOverride?.linter?.rules?.style?.noRestrictedGlobals?.options?.deniedGlobals ?? {};
    for (const name of CLOCK_AND_RANDOM_GLOBALS) {
      expect(deniedGlobals).toHaveProperty(name);
    }
    for (const nodeGlobal of ["process", "Buffer", "require", "global"]) {
      expect(deniedGlobals).not.toHaveProperty(nodeGlobal);
    }
  });

  it("still passes biome check on packages/console/src without regression", () => {
    const biomeBin = resolve(rootDir, "node_modules/.bin/biome");
    expect(() => {
      execFileSync(biomeBin, ["check", "packages/console/src"], {
        cwd: rootDir,
        stdio: "pipe",
      });
    }).not.toThrow();
  });
});

