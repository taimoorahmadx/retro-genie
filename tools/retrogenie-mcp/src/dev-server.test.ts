import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ensureDevServer, findDevServer } from "./dev-server";

const servers: Server[] = [];

async function startServer(
  handler: RequestListener,
  host = "127.0.0.1",
): Promise<{ server: Server; port: number }> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, host, () => resolve());
  });
  const addr = server.address() as AddressInfo;
  return { server, port: addr.port };
}

afterEach(async () => {
  delete process.env.RETROGENIE_DEV_URL;
  while (servers.length > 0) {
    const server = servers.pop();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
});

describe("findDevServer", () => {
  it("finds a valid ping on a port other than 5173", async () => {
    const { port } = await startServer((req, res) => {
      if (req.url === "/__retrogenie/ping") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ app: "retrogenie-web", cartridges: ["hello-ghost"] }));
        return;
      }
      res.writeHead(404).end();
    });

    expect(port).not.toBe(5173);
    const found = await findDevServer({ ports: [port], timeoutMs: 400 });
    expect(found).toEqual({
      origin: `http://localhost:${port}`,
      cartridges: ["hello-ghost"],
    });
  });

  it("ignores servers with a different app value or invalid JSON", async () => {
    const wrongApp = await startServer((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ app: "other-app", cartridges: ["hello-ghost"] }));
    });
    const badJson = await startServer((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end("not json{{{");
    });

    const found = await findDevServer({
      ports: [wrongApp.port, badJson.port],
      timeoutMs: 400,
    });
    expect(found).toBeNull();
  });

  it("times out hanging probes after 400 ms", async () => {
    const hanging = await startServer((_req, _res) => {
      // Never respond.
    });

    const start = Date.now();
    const found = await findDevServer({ ports: [hanging.port], timeoutMs: 400 });
    const elapsed = Date.now() - start;

    expect(found).toBeNull();
    expect(elapsed).toBeGreaterThanOrEqual(350);
    expect(elapsed).toBeLessThan(2000);
  });

  it("honors RETROGENIE_DEV_URL when it is localhost or 127.0.0.1", async () => {
    const { port } = await startServer((req, res) => {
      if (req.url === "/__retrogenie/ping") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ app: "retrogenie-web", cartridges: ["my-cart"] }));
        return;
      }
      res.writeHead(404).end();
    });

    process.env.RETROGENIE_DEV_URL = `http://127.0.0.1:${port}`;
    const found = await findDevServer({ ports: [], timeoutMs: 400 });
    expect(found).toEqual({
      origin: `http://127.0.0.1:${port}`,
      cartridges: ["my-cart"],
    });
  });

  it("ignores non-localhost RETROGENIE_DEV_URL with a stderr note and only probes localhost", async () => {
    const stderrSpy = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const { port } = await startServer((req, res) => {
      if (req.url === "/__retrogenie/ping") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ app: "retrogenie-web", cartridges: ["hello-ghost"] }));
        return;
      }
      res.writeHead(404).end();
    });

    process.env.RETROGENIE_DEV_URL = "https://evil.example.com:8080";
    const found = await findDevServer({ ports: [port], timeoutMs: 400 });

    expect(found).toEqual({
      origin: `http://localhost:${port}`,
      cartridges: ["hello-ghost"],
    });
    expect(stderrSpy).toHaveBeenCalled();
    const note = stderrSpy.mock.calls.map((c) => String(c[0])).join("");
    expect(note).toContain("RETROGENIE_DEV_URL");
    stderrSpy.mockRestore();
  });
});

describe("ensureDevServer", () => {
  it("returns a running server without starting another", async () => {
    const { port } = await startServer((req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        req.url === "/__retrogenie/ping"
          ? JSON.stringify({ app: "retrogenie-web", cartridges: ["a"] })
          : "{}",
      );
    });
    const start = vi.fn();
    const result = await ensureDevServer("/repo", { ports: [port], start });
    expect(result?.origin).toBe(`http://localhost:${port}`);
    expect(start).not.toHaveBeenCalled();
  });
  it("gives up after waitMs and returns null when the started server never answers", async () => {
    const start = vi.fn(() => ({ onFailure: () => undefined }));
    const began = Date.now();
    const result = await ensureDevServer("/repo", {
      ports: [],
      start,
      waitMs: 300,
      pollMs: 50,
      timeoutMs: 50,
    });
    expect(result).toBeNull();
    expect(start).toHaveBeenCalledWith("/repo");
    expect(Date.now() - began).toBeLessThan(3000);
  });
  it("stops waiting at once when the start command fails", async () => {
    const start = vi.fn((_root: string) => ({
      onFailure: (callback: () => void) => {
        setTimeout(callback, 20);
      },
    }));
    const began = Date.now();
    const result = await ensureDevServer("/repo", {
      ports: [],
      start,
      waitMs: 10_000,
      pollMs: 50,
      timeoutMs: 50,
    });
    expect(result).toBeNull();
    expect(Date.now() - began).toBeLessThan(2000);
  });
});
