// Scans the source files of packages/cartridge for anything that would make output differ between
// calls or hosts: clocks, random sources, the environment, native compression, and code evaluation.
// Spec: cartridge-format, task 1.4. Requirements 1.7, 2.2.
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = fileURLToPath(new URL(".", import.meta.url));

const FORBIDDEN: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: "Date", pattern: /\bDate\b/ },
  { name: "Math.random", pattern: /\bMath\s*\.\s*random\b/ },
  { name: "performance", pattern: /\bperformance\b/ },
  { name: "process", pattern: /\bprocess\b/ },
  { name: "crypto", pattern: /\bcrypto\b/ },
  { name: "CompressionStream", pattern: /\bCompressionStream\b/ },
  { name: "eval", pattern: /\beval\b/ },
  { name: "new Function", pattern: /\bnew\s+Function\b/ },
];

function isTestFile(path: string): boolean {
  return /\.test\.ts$/.test(path);
}

function sourceFiles(dir: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = `${dir}${entry.name}`;
    if (entry.isDirectory()) {
      found.push(...sourceFiles(`${path}/`));
    } else if (entry.isFile() && path.endsWith(".ts") && !isTestFile(path)) {
      found.push(path);
    }
  }
  return found.sort();
}

// A comment may name a forbidden thing to explain why it is avoided (envelope.ts does), so only
// code is scanned. A // after a colon belongs to a URL and stays.
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");
}

function findings(text: string): string[] {
  const code = stripComments(text);
  return FORBIDDEN.filter(({ pattern }) => pattern.test(code)).map(({ name }) => name);
}

describe("the scanner", () => {
  it("flags each forbidden name in code", () => {
    expect(findings("const t = new Date();")).toEqual(["Date"]);
    expect(findings("const r = Math.random();")).toEqual(["Math.random"]);
    expect(findings("const t = performance.now();")).toEqual(["performance"]);
    expect(findings("const e = process.env.X;")).toEqual(["process"]);
    expect(findings('import { createHash } from "node:crypto";')).toEqual(["crypto"]);
    expect(findings("new CompressionStream('deflate');")).toEqual(["CompressionStream"]);
    expect(findings("eval('1');")).toEqual(["eval"]);
    expect(findings("new Function('return 1');")).toEqual(["new Function"]);
  });

  it("ignores a forbidden name in a comment and a longer identifier", () => {
    expect(findings("// never CompressionStream or Date.now\nconst a = 1;")).toEqual([]);
    expect(findings("/* process.env, crypto */ const a = 1;")).toEqual([]);
    expect(findings("const reprocess = 1; const retrieval = 2; const decodeDate = 3;")).toEqual([]);
  });
});

describe("packages/cartridge source files", () => {
  const files = sourceFiles(SRC);

  it("finds the source files of the package and no test file", () => {
    const names = files.map((path) => path.slice(SRC.length));
    for (const expected of [
      "base64url.ts",
      "canonicalize.ts",
      "cartridge-id.ts",
      "decode.ts",
      "encode.ts",
      "envelope.ts",
      "inflate-capped.ts",
      "index.ts",
      "sha256.ts",
      "share-link.ts",
      "size-fns.ts",
      "types.ts",
    ]) {
      expect(names).toContain(expected);
    }
    expect(names.some((name) => name.endsWith(".test.ts"))).toBe(false);
  });

  it("uses no clock, random source, environment, native compression, or code evaluation", () => {
    const report: Record<string, string[]> = {};
    for (const file of files) {
      const found = findings(readFileSync(file, "utf8"));
      if (found.length > 0) {
        report[file.slice(SRC.length)] = found;
      }
    }
    expect(report).toEqual({});
  });
});
