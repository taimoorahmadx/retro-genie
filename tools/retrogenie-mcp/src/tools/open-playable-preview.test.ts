import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openPlayablePreview } from "./open-playable-preview";

const REPO_ROOT = path.resolve(fileURLToPath(new URL("../../../..", import.meta.url)));
const CTX = { repoRoot: REPO_ROOT };

const servers: Server[] = [];

async function startPingServer(cartridges: readonly string[]): Promise<number> {
  const server = createServer((req, res) => {
    if (req.url === "/__retrogenie/ping") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ app: "retrogenie-web", cartridges }));
      return;
    }
    res.writeHead(404).end();
  });
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  return (server.address() as AddressInfo).port;
}

afterEach(async () => {
  vi.restoreAllMocks();
  while (servers.length > 0) {
    const server = servers.pop();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
});

describe("open_playable_preview tool", () => {
  it("returns <origin>/?cart=<slug> and Browser: Open Integrated Browser instruction when found", async () => {
    const port = await startPingServer(["hello-ghost"]);
    const res = await openPlayablePreview({ slug: "hello-ghost" }, CTX, {
      devServer: { ports: [port], timeoutMs: 400 },
    });

    expect(res.isError).not.toBe(true);
    const payload = JSON.parse((res.content[0] as { type: "text"; text: string }).text) as {
      url: string;
      instruction: string;
    };
    expect(payload.url).toBe(`http://localhost:${port}/?cart=hello-ghost`);
    expect(payload.instruction).toContain("Browser: Open Integrated Browser");
  });

  it("returns an error when the slug is missing from the ping list", async () => {
    const port = await startPingServer(["hello-ghost"]);
    const res = await openPlayablePreview({ slug: "missing-game" }, CTX, {
      devServer: { ports: [port], timeoutMs: 400 },
    });

    expect(res.isError).toBe(true);
    const text = (res.content[0] as { type: "text"; text: string }).text;
    expect(text).toContain("slug not found by the dev server");
  });

  it("starts no process when a dev server already answers", async () => {
    const port = await startPingServer(["hello-ghost"]);
    const start = vi.fn();
    const res = await openPlayablePreview({ slug: "hello-ghost" }, CTX, {
      devServer: { ports: [port], timeoutMs: 400 },
      startDevServer: start,
    });
    expect(res.isError).not.toBe(true);
    expect(start).not.toHaveBeenCalled();
  });
  it("starts the dev server from the repo root when none runs, then returns the URL", async () => {
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", () => resolve()));
    const port = (probe.address() as AddressInfo).port;
    await new Promise<void>((resolve) => probe.close(() => resolve()));
    const start = vi.fn(() => {
      // The "dev server" comes up a moment after the start request.
      setTimeout(() => {
        const server = createServer((req, res) => {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(
            req.url === "/__retrogenie/ping"
              ? JSON.stringify({ app: "retrogenie-web", cartridges: ["hello-ghost"] })
              : "{}",
          );
        });
        servers.push(server);
        server.listen(port, "127.0.0.1");
      }, 150);
      return { onFailure: () => undefined };
    });
    const res = await openPlayablePreview({ slug: "hello-ghost" }, CTX, {
      devServer: { ports: [port], timeoutMs: 200 },
      startDevServer: start,
      waitMs: 5000,
      pollMs: 50,
    });
    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith(REPO_ROOT);
    expect(res.isError).not.toBe(true);
    const payload = JSON.parse((res.content[0] as { type: "text"; text: string }).text) as {
      url: string;
    };
    expect(payload.url).toBe(`http://localhost:${port}/?cart=hello-ghost`);
  });
  it("says what to run by hand when the dev server never answers", async () => {
    const start = vi.fn(() => ({ onFailure: () => undefined }));
    const res = await openPlayablePreview({ slug: "hello-ghost" }, CTX, {
      devServer: { ports: [], timeoutMs: 100 },
      startDevServer: start,
      waitMs: 300,
      pollMs: 50,
    });
    expect(start).toHaveBeenCalledTimes(1);
    expect(res.isError).toBe(true);
    const text = (res.content[0] as { type: "text"; text: string }).text;
    expect(text).toContain("pnpm devkit");
  });
});
