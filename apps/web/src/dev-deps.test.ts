import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

const EXPECTED_DEPENDENCIES = [
  "@retrogenie/cartridge",
  "@retrogenie/camera",
  "@retrogenie/console",
  "@retrogenie/engines",
  "@retrogenie/genie",
  "@retrogenie/schema",
  "qrcode-generator",
  "react",
  "react-dom",
].sort();

function readWebPackageJson(): PackageJson {
  const raw = readFileSync(new URL("../package.json", import.meta.url), "utf8");
  return JSON.parse(raw) as PackageJson;
}

describe("apps/web package.json devDependencies", () => {
  it("pins fast-check at exactly 4.10.2 in devDependencies", () => {
    const pkg = readWebPackageJson();
    expect(pkg.devDependencies?.["fast-check"]).toBe("4.10.2");
    expect(pkg.dependencies?.["fast-check"]).toBeUndefined();
  });

  it("adds @retrogenie/devkit as workspace:* only in devDependencies", () => {
    const pkg = readWebPackageJson();
    expect(pkg.devDependencies?.["@retrogenie/devkit"]).toBe("workspace:*");
    expect(pkg.dependencies?.["@retrogenie/devkit"]).toBeUndefined();
  });

  it("keeps runtime dependencies unchanged", () => {
    const pkg = readWebPackageJson();
    const actualDeps = Object.keys(pkg.dependencies ?? {}).sort();
    expect(actualDeps).toEqual(EXPECTED_DEPENDENCIES);
  });
});
