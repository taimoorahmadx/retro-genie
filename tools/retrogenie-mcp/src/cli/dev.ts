import { spawn } from "node:child_process";
import { DEV_SERVER_COMMAND, ensureDevServer } from "../dev-server";
import { repoRoot } from "../paths";

/**
 * `pnpm devkit`: makes sure the web dev server runs and prints the preview URL of each cartridge.
 * A server that was already running is left alone and this command exits. A server started here
 * stays attached to this terminal, so Ctrl+C stops it.
 */
async function main(): Promise<number> {
  const root = repoRoot();
  let child: ReturnType<typeof spawn> | null = null;
  const server = await ensureDevServer(root, {
    waitMs: 60_000,
    start: (dir) => {
      child = spawn("pnpm", ["--filter", "@retrogenie/web", "dev"], {
        cwd: dir,
        stdio: "inherit",
        shell: process.platform === "win32",
      });
      return {
        onFailure: (callback) => {
          child?.on("error", callback);
          child?.on("exit", (code) => {
            if (code !== 0) callback();
          });
        },
      };
    },
  });
  if (server === null) {
    process.stderr.write(
      `The dev server did not start. Try \`${DEV_SERVER_COMMAND}\` to see why.\n`,
    );
    return 1;
  }
  const urls =
    server.cartridges.length > 0
      ? server.cartridges.map((slug) => `${server.origin}/?cart=${slug}`)
      : [server.origin];
  process.stdout.write(`\nCartridge previews:\n${urls.map((url) => `  ${url}`).join("\n")}\n`);
  if (child === null) return 0;
  const started: ReturnType<typeof spawn> = child;
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => started.kill(signal));
  }
  return new Promise((resolve) => {
    started.on("exit", (code) => resolve(code ?? 0));
  });
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  },
);
