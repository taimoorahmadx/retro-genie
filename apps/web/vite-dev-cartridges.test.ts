import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createPingMiddleware,
  devCartridgesPlugin,
  VIRTUAL_CARTRIDGES_ID,
} from "./vite-dev-cartridges";

const tempDirs: string[] = [];

function makeTempCartridges(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "rg-carts-"));
  tempDirs.push(dir);
  // Valid cartridge folders (contain index.ts)
  mkdirSync(path.join(dir, "hello-ghost"));
  writeFileSync(path.join(dir, "hello-ghost", "index.ts"), "export const cartridge = {};\n");
  mkdirSync(path.join(dir, "alpha-cart"));
  writeFileSync(path.join(dir, "alpha-cart", "index.ts"), "export const cartridge = {};\n");
  // Folder without index.ts and stray file must be ignored
  mkdirSync(path.join(dir, "empty-folder"));
  writeFileSync(path.join(dir, "README.md"), "ignore me\n");
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe("devCartridgesPlugin", () => {
  it("sets apply to serve", () => {
    const plugin = devCartridgesPlugin();
    expect(plugin.apply).toBe("serve");
  });

  it("resolves and loads virtual:retrogenie-cartridges", () => {
    const dir = makeTempCartridges();
    const plugin = devCartridgesPlugin({ cartridgesDir: dir });

    const resolveId = plugin.resolveId as (id: string) => string | undefined;
    const load = plugin.load as (id: string) => string | undefined;

    const resolved = resolveId(VIRTUAL_CARTRIDGES_ID);
    expect(resolved).toBeTruthy();
    expect(resolveId("some-other-id")).toBeUndefined();

    const code = load(resolved as string);
    expect(code).toContain("export const cartridgeLoaders =");
    expect(code).toContain('"alpha-cart": () => import(');
    expect(code).toContain('"hello-ghost": () => import(');
    expect(code).toContain("hello-ghost/index.ts");
    expect(code).not.toContain("empty-folder");
  });

  it("serves GET /__retrogenie/ping with folders containing index.ts and rejects non-GET", () => {
    const dir = makeTempCartridges();
    const handler = createPingMiddleware(dir);

    const runReq = (method: string, url: string) => {
      let statusCode = 0;
      const headers: Record<string, string> = {};
      let body = "";
      const next = vi.fn();
      const res = {
        setHeader: (k: string, v: string) => {
          headers[k.toLowerCase()] = v;
        },
        end: (chunk?: string) => {
          if (chunk) body += chunk;
        },
        get statusCode() {
          return statusCode;
        },
        set statusCode(code: number) {
          statusCode = code;
        },
      } as unknown as ServerResponse;
      handler({ method, url } as IncomingMessage, res, next);
      return { statusCode, headers, body, next };
    };

    const getRes = runReq("GET", "/__retrogenie/ping");
    expect(getRes.next).not.toHaveBeenCalled();
    expect(getRes.statusCode).toBe(200);
    expect(JSON.parse(getRes.body)).toEqual({
      app: "retrogenie-web",
      cartridges: ["alpha-cart", "hello-ghost"],
    });

    const postRes = runReq("POST", "/__retrogenie/ping");
    expect(postRes.next).not.toHaveBeenCalled();
    expect(postRes.statusCode).toBe(405);

    const otherRes = runReq("GET", "/other");
    expect(otherRes.next).toHaveBeenCalledTimes(1);
  });
});
