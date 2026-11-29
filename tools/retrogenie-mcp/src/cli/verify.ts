import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { parseSlug, repoRoot } from "../paths";
import { type VerifyResult, verifyCartridge } from "../verify/core";
import { formatVerifyReport } from "../verify/report";

const SEED_MAX = 0xffffffff;

interface ParsedArgs {
  readonly slug?: string;
  readonly all: boolean;
  readonly changed: boolean;
  readonly json: boolean;
  readonly staticChecks: boolean;
  readonly timeoutMs?: number;
  readonly seed?: number;
  readonly log?: string;
  readonly cartridgesDir?: string;
}

function parseIntArg(flag: string, value: string | undefined, min: number, max: number): number {
  if (value === undefined || !/^\d+$/.test(value)) {
    throw new Error(`Invalid value for ${flag}: expected an integer.`);
  }
  const n = Number.parseInt(value, 10);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new Error(`Invalid value for ${flag}: out of range [${min}, ${max}].`);
  }
  return n;
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  let slug: string | undefined;
  let all = false;
  let changed = false;
  let json = false;
  let staticChecks = true;
  let timeoutMs: number | undefined;
  let seed: number | undefined;
  let log: string | undefined;
  let cartridgesDir: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? "";
    if (arg === "--all") {
      all = true;
    } else if (arg === "--changed") {
      changed = true;
    } else if (arg === "--json") {
      json = true;
    } else if (arg === "--no-static") {
      staticChecks = false;
    } else if (arg === "--timeout") {
      timeoutMs = parseIntArg("--timeout", argv[++i], 1, 600_000);
    } else if (arg === "--seed") {
      seed = parseIntArg("--seed", argv[++i], 0, SEED_MAX);
    } else if (arg === "--log") {
      const next = argv[++i];
      if (next === undefined) throw new Error("Missing value for --log.");
      log = next;
    } else if (arg === "--cartridges-dir") {
      const next = argv[++i];
      if (next === undefined) throw new Error("Missing value for --cartridges-dir.");
      cartridgesDir = next;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown flag: ${arg}`);
    } else if (slug !== undefined) {
      throw new Error(`Unexpected extra argument: ${arg}`);
    } else {
      slug = parseSlug(arg);
    }
  }

  const modeCount = (slug !== undefined ? 1 : 0) + (all ? 1 : 0) + (changed ? 1 : 0);
  if (modeCount !== 1) {
    throw new Error("Specify exactly one of <slug>, --all, or --changed.");
  }

  return {
    ...(slug !== undefined ? { slug } : {}),
    all,
    changed,
    json,
    staticChecks,
    ...(timeoutMs !== undefined ? { timeoutMs } : {}),
    ...(seed !== undefined ? { seed } : {}),
    ...(log !== undefined ? { log } : {}),
    ...(cartridgesDir !== undefined ? { cartridgesDir } : {}),
  };
}

function listAllSlugs(cartridgesDir: string): string[] {
  if (!existsSync(cartridgesDir)) return [];
  return readdirSync(cartridgesDir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && existsSync(path.join(cartridgesDir, entry.name, "index.ts")),
    )
    .map((entry) => parseSlug(entry.name))
    .sort();
}

function listChangedSlugs(cwd: string): string[] {
  const out = execFileSync("git", ["status", "--porcelain", "--", "cartridges"], {
    cwd,
    encoding: "utf8",
  });
  const slugs = new Set<string>();
  for (const rawLine of out.split("\n")) {
    const line = rawLine.trimEnd();
    if (line.length < 4) continue;
    const rawPath = line.slice(3).trim();
    const filePath = rawPath.includes(" -> ") ? (rawPath.split(" -> ").pop() ?? "") : rawPath;
    const parts = filePath.replace(/\\/g, "/").split("/");
    if (parts[0] === "cartridges" && parts[1]) {
      slugs.add(parseSlug(parts[1]));
    }
  }
  return [...slugs].sort();
}

async function main(): Promise<number> {
  let args: ParsedArgs;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    return 2;
  }

  const cwd = process.cwd();
  const root = existsSync(path.join(cwd, "cartridges")) ? cwd : repoRoot();
  const cartridgesDir = args.cartridgesDir ?? path.join(root, "cartridges");

  let targets: string[];
  try {
    targets = args.slug
      ? [args.slug]
      : args.all
        ? listAllSlugs(cartridgesDir)
        : listChangedSlugs(root);
  } catch (err) {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    return 2;
  }

  const results: VerifyResult[] = [];
  for (const slug of targets) {
    const res = await verifyCartridge(slug, {
      static: args.staticChecks,
      cartridgesDir,
      cwd: root,
      ...(args.timeoutMs !== undefined ? { timeoutMs: args.timeoutMs } : {}),
      ...(args.seed !== undefined ? { seed: args.seed } : {}),
      ...(args.log !== undefined ? { log: args.log } : {}),
    });
    results.push(res);
  }

  if (args.json) {
    const payload = args.slug ? results[0] : results;
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else if (results.length === 0) {
    process.stdout.write("No cartridges to verify.\n");
  } else {
    process.stdout.write(`${results.map(formatVerifyReport).join("\n\n")}\n`);
  }

  return results.every((r) => r.ok) ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(2);
  },
);
