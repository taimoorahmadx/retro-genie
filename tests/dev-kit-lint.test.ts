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

describe("Task 3.4: phone code cannot import Dev Kit or dev/cartridge modules", () => {
  it("bans @retrogenie/devkit, cartridges/, and ./dev/* in apps/web/src/**", () => {
    const config = readBiomeConfig();
    const webOverride = config.overrides?.find(
      (entry) => entry.includes?.length === 1 && entry.includes.includes("apps/web/src/**"),
    );
    expect(webOverride).toBeDefined();

    const restrictedImports = webOverride?.linter?.rules?.style?.noRestrictedImports;
    expect(typeof restrictedImports).toBe("object");
    if (typeof restrictedImports === "object" && restrictedImports !== null) {
      expect(restrictedImports.level).toBe("error");
      const groups = restrictedImports.options?.patterns?.flatMap((p) => p.group ?? []) ?? [];
      expect(groups).toContain("@retrogenie/devkit");
      expect(groups.some((g) => g.includes("cartridges/"))).toBe(true);
      expect(groups).toContain("./dev/*");
    }
  });

  it("exempts apps/web/src/dev/** and apps/web/src/main.tsx from the phone import ban", () => {
    const config = readBiomeConfig();
    const devExemption = config.overrides?.find(
      (entry) =>
        entry.includes?.includes("apps/web/src/dev/**") &&
        entry.includes?.includes("apps/web/src/main.tsx"),
    );
    expect(devExemption).toBeDefined();
    expect(devExemption?.linter?.rules?.style?.noRestrictedImports).toBe("off");
  });

  it("exempts apps/web/src/**/*.test.ts and .test.tsx from the @retrogenie/devkit ban", () => {
    const config = readBiomeConfig();
    const testExemption = config.overrides?.find(
      (entry) =>
        entry.includes?.includes("apps/web/src/**/*.test.ts") &&
        entry.includes?.includes("apps/web/src/**/*.test.tsx"),
    );
    expect(testExemption).toBeDefined();

    const restrictedImports = testExemption?.linter?.rules?.style?.noRestrictedImports;
    if (restrictedImports === "off") {
      expect(restrictedImports).toBe("off");
    } else if (typeof restrictedImports === "object" && restrictedImports !== null) {
      const groups = restrictedImports.options?.patterns?.flatMap((p) => p.group ?? []) ?? [];
      expect(groups).not.toContain("@retrogenie/devkit");
    } else {
      expect.unreachable("Expected test override to relax @retrogenie/devkit ban");
    }
  });
});
describe("Task 3.4: phone code cannot import Dev Kit or dev/cartridge modules", () => {
  it("bans @retrogenie/devkit, cartridges/, and ./dev/* in apps/web/src/**", () => {
    const config = readBiomeConfig();
    const webOverride = config.overrides?.find(
      (entry) =>
        entry.includes?.length === 1 && entry.includes.includes("apps/web/src/**"),
    );
    expect(webOverride).toBeDefined();

    const restrictedImports = webOverride?.linter?.rules?.style?.noRestrictedImports;
    expect(typeof restrictedImports).toBe("object");
    if (typeof restrictedImports === "object" && restrictedImports !== null) {
      expect(restrictedImports.level).toBe("error");
      const groups = restrictedImports.options?.patterns?.flatMap((p) => p.group ?? []) ?? [];
      expect(groups).toContain("@retrogenie/devkit");
      expect(groups.some((g) => g.includes("cartridges/"))).toBe(true);
      expect(groups).toContain("./dev/*");
    }
  });

  it("exempts apps/web/src/dev/** and apps/web/src/main.tsx from the phone import ban", () => {
    const config = readBiomeConfig();
    const devExemption = config.overrides?.find(
      (entry) =>
        entry.includes?.includes("apps/web/src/dev/**") &&
        entry.includes?.includes("apps/web/src/main.tsx"),
    );
    expect(devExemption).toBeDefined();
    expect(devExemption?.linter?.rules?.style?.noRestrictedImports).toBe("off");
  });

  it("exempts apps/web/src/**/*.test.ts and .test.tsx from the @retrogenie/devkit ban", () => {
    const config = readBiomeConfig();
    const testExemption = config.overrides?.find(
      (entry) =>
        entry.includes?.includes("apps/web/src/**/*.test.ts") &&
        entry.includes?.includes("apps/web/src/**/*.test.tsx"),
    );
    expect(testExemption).toBeDefined();

    const restrictedImports = testExemption?.linter?.rules?.style?.noRestrictedImports;
    if (restrictedImports === "off") {
      expect(restrictedImports).toBe("off");
    } else if (typeof restrictedImports === "object" && restrictedImports !== null) {
      const groups = restrictedImports.options?.patterns?.flatMap((p) => p.group ?? []) ?? [];
      expect(groups).not.toContain("@retrogenie/devkit");
    } else {
      expect.unreachable("Expected test override to relax @retrogenie/devkit ban");
    }
  });
});

