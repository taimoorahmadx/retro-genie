// Proves the determinism guard still fires for packages/engines. It lints determinism-bad.ts with
// the self-test config and exits non-zero unless Biome reports a diagnostic on every line that
// carries an `// expect: <rule>` marker. Exit codes from Biome are ignored on purpose: the fixture
// is meant to fail, so only the reported diagnostics count.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");
const fixture = join(here, "determinism-bad.ts");
const selftestConfig = join(here, "biome.selftest.json");
const biomeBin = join(root, "node_modules", ".bin", "biome");

// Biome diagnostic categories for each marker. `plugin` is the GritQL determinism plugin.
const categoryByRule = {
  noRestrictedGlobals: "lint/style/noRestrictedGlobals",
  determinism: "plugin",
};

const expectations = [];
readFileSync(fixture, "utf8")
  .split("\n")
  .forEach((text, index) => {
    const match = /\/\/ expect: (\w+)\s*$/.exec(text);
    if (!match) return;
    const rule = match[1];
    if (!(rule in categoryByRule)) {
      throw new Error(`Unknown expect marker "${rule}" on line ${index + 1}`);
    }
    expectations.push({ line: index + 1, rule });
  });

if (expectations.length === 0) {
  console.error("Self-test failed: the fixture has no // expect markers.");
  process.exit(1);
}

const run = spawnSync(
  biomeBin,
  [
    "lint",
    `--config-path=${relative(root, selftestConfig)}`,
    "--reporter=json",
    relative(root, fixture),
  ],
  { cwd: root, encoding: "utf8" },
);

let report;
try {
  report = JSON.parse(run.stdout);
} catch {
  console.error("Self-test failed: Biome did not return a JSON report.");
  console.error(run.stderr || run.stdout);
  process.exit(1);
}

const diagnostics = Array.isArray(report.diagnostics) ? report.diagnostics : [];
const missing = expectations.filter(
  ({ line, rule }) =>
    !diagnostics.some(
      (d) => d.category === categoryByRule[rule] && d.location?.start?.line === line,
    ),
);

if (missing.length > 0) {
  console.error(
    `Self-test failed: ${missing.length} of ${expectations.length} expected breaks not reported.`,
  );
  for (const { line, rule } of missing) {
    console.error(`  line ${line}: expected ${rule} (${categoryByRule[rule]})`);
  }
  process.exit(1);
}

console.log(
  `Determinism guard self-test passed: ${expectations.length} of ${expectations.length} expected breaks reported.`,
);
