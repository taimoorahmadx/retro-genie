import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { repoRoot } from "../paths";

const ROOT = repoRoot();
const CLI_PATH = path.join(ROOT, "tools/retrogenie-mcp/src/cli/dev.ts");
const TSX_BIN = path.join(ROOT, "tools/retrogenie-mcp/node_modules/.bin/tsx");
const servers: Server[] = [];

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop();
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

function runCli(env: Record<string, string>): Promise<{ code: number | null; stdout: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(TSX_BIN, [CLI_PATH], {
      cwd: ROOT,
      env: { PATH: process.env.PATH ?? "", ...env },
      stdio: "pipe",
    });
    let stdout = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`dev CLI timed out. stdout: ${stdout}`));
    }, 30_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout });
    });
  });
}

describe("pnpm devkit (dev CLI)", () => {
  it("prints one preview URL per cartridge and exits 0 without starting a second server", async () => {
    const server = createServer((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        req.url === "/__retrogenie/ping"
          ? JSON.stringify({ app: "retrogenie-web", cartridges: ["hello-ghost", "moon-drifter"] })
          : "{}",
      );
    });
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const port = (server.address() as AddressInfo).port;
    const result = await runCli({ RETROGENIE_DEV_URL: `http://localhost:${port}` });
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(`http://localhost:${port}/?cart=hello-ghost`);
    expect(result.stdout).toContain(`http://localhost:${port}/?cart=moon-drifter`);
  }, 40_000);
});
