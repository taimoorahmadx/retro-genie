// Run by Vercel after `vite build` (see apps/web/vercel.json). Writes `.vercel/output`, the Vercel
// Build Output API folder (https://vercel.com/docs/build-output-api): the built app as static
// files plus one Node function, /api/genie (D-127). The function is bundled into a single file
// because the workspace packages ship TypeScript source that Node cannot load on its own.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(webRoot, "../..");
const distDir = resolve(webRoot, "dist");
const outputDir = resolve(webRoot, ".vercel/output");
const functionDir = resolve(outputDir, "functions/api/genie.func");
const entry = resolve(repoRoot, "apps/api/src/vercel-function.ts");
// Keep above the run deadline in apps/api/src/vercel-function.ts. 60 s is the longest every plan
// allows. On a plan that allows more, raise both numbers together.
const MAX_DURATION_SECONDS = 60;

if (!existsSync(resolve(distDir, "index.html"))) {
  throw new Error("apps/web/dist is missing. Run `vite build` first.");
}

// The genie's system prompt is generated from the steering files and is not committed.
// The generator needs a TypeScript runner that resolves extensionless imports; tsx is the one
// the repo already has (tools/retrogenie-mcp).
const tsx = resolve(repoRoot, "tools/retrogenie-mcp/node_modules/.bin/tsx");
if (!existsSync(tsx)) {
  throw new Error(`tsx not found at ${tsx}. Run the install from the repository root.`);
}
execFileSync(tsx, ["packages/genie/scripts/build-generated.ts"], {
  cwd: repoRoot,
  stdio: "inherit",
});

rmSync(outputDir, { recursive: true, force: true });
mkdirSync(resolve(outputDir, "static"), { recursive: true });
cpSync(distDir, resolve(outputDir, "static"), { recursive: true });

await build({
  configFile: false,
  root: repoRoot,
  logLevel: "warn",
  ssr: { noExternal: true, target: "node" },
  build: {
    ssr: entry,
    outDir: functionDir,
    emptyOutDir: true,
    target: "node22",
    minify: false,
    rollupOptions: { output: { format: "esm", entryFileNames: "index.mjs" } },
  },
});

writeFileSync(
  resolve(functionDir, ".vc-config.json"),
  `${JSON.stringify(
    {
      runtime: "nodejs22.x",
      handler: "index.mjs",
      launcherType: "Nodejs",
      maxDuration: MAX_DURATION_SECONDS,
    },
    null,
    2,
  )}\n`,
);
// The app is a single page with no server routes besides the function, so the filesystem phase
// (static files, then functions by path) is all the routing it needs.
writeFileSync(
  resolve(outputDir, "config.json"),
  `${JSON.stringify({ version: 3, routes: [{ handle: "filesystem" }] }, null, 2)}\n`,
);
process.stdout.write(`build-vercel-output: wrote ${outputDir}\n`);
