// Spec: dev-kit, task 3.8. Isolation layer L1 (R1.1, R1.5, R5.6, R5.7): the production build never
// contains a code cartridge, the dev cartridge loader, or the cart route.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const webDir = fileURLToPath(new URL("../..", import.meta.url));

const NEEDLES = [
  "retrogenie.code_cartridge.v1",
  "cartridges/",
  "virtual:retrogenie-cartridges",
  "hello-ghost",
  "cart-route",
] as const;

interface EmittedFile {
  readonly path: string;
  readonly content: string;
}

interface Leak {
  readonly path: string;
  readonly needle: string;
}

/** Returns one hit for every needle found in every file. An empty array means the scan is clean. */
function findLeaks(files: readonly EmittedFile[], needles: readonly string[]): Leak[] {
  const leaks: Leak[] = [];
  for (const file of files) {
    for (const needle of needles) {
      if (file.content.includes(needle)) {
        leaks.push({ path: file.path, needle });
      }
    }
  }
  return leaks;
}

function listFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...listFiles(full));
    } else {
      found.push(full);
    }
  }
  return found;
}

const tempDirs: string[] = [];

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("production bundle isolation", () => {
  it("DK-ISO findLeaks reports a needle found in an in-memory file", () => {
    const files: EmittedFile[] = [
      { path: "assets/clean.js", content: "console.log('nothing here');" },
      { path: "assets/dirty.js", content: 'import("virtual:retrogenie-cartridges")' },
    ];
    expect(findLeaks(files, NEEDLES)).toEqual([
      { path: "assets/dirty.js", needle: "virtual:retrogenie-cartridges" },
    ]);
    expect(findLeaks([files[0] as EmittedFile], NEEDLES)).toEqual([]);
  });

  it("DK-ISO vite build with VITE_PLAYTEST_BUILD=1 emits no code cartridge, loader, or cart route", () => {
    const outDir = mkdtempSync(path.join(tmpdir(), "rg-prod-bundle-"));
    tempDirs.push(outDir);
    execFileSync(
      path.join(webDir, "node_modules", ".bin", "vite"),
      ["build", "--outDir", outDir, "--emptyOutDir"],
      {
        cwd: webDir,
        // Vitest sets NODE_ENV=test, which makes Vite keep import.meta.env.DEV true and so keeps the
        // dev-only cart route. The build script runs without it, so the test must too.
        env: { ...process.env, NODE_ENV: "production", VITEST: "", VITE_PLAYTEST_BUILD: "1" },
        stdio: "pipe",
        timeout: 170_000,
      },
    );
    const emitted = listFiles(outDir).map((file) => ({
      path: path.relative(outDir, file),
      content: readFileSync(file, "latin1"),
    }));
    // A build that emitted nothing would pass the scan for the wrong reason.
    expect(emitted.some((file) => file.path.endsWith(".js"))).toBe(true);
    expect(findLeaks(emitted, NEEDLES)).toEqual([]);
  }, 180_000);

  it("DK-ISO the service worker and the manifest do not mention cartridges (R5.7)", () => {
    for (const name of ["sw.js", "manifest.webmanifest"]) {
      const text = readFileSync(path.join(webDir, "public", name), "utf8").toLowerCase();
      expect(text, name).not.toContain("cart");
      expect(text, name).not.toContain("cartridges");
    }
  });
});
