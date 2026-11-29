import { existsSync, readdirSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

export const VIRTUAL_CARTRIDGES_ID = "virtual:retrogenie-cartridges";
const RESOLVED_VIRTUAL_CARTRIDGES_ID = `\0${VIRTUAL_CARTRIDGES_ID}`;
const PING_PATH = "/__retrogenie/ping";

const DEFAULT_CARTRIDGES_DIR = fileURLToPath(new URL("../../cartridges", import.meta.url));

export interface DevCartridgesOptions {
  readonly cartridgesDir?: string;
}

export function listCartridgeSlugs(cartridgesDir: string = DEFAULT_CARTRIDGES_DIR): string[] {
  if (!existsSync(cartridgesDir)) {
    return [];
  }
  return readdirSync(cartridgesDir, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && existsSync(path.join(cartridgesDir, entry.name, "index.ts")),
    )
    .map((entry) => entry.name)
    .sort();
}

export function createPingMiddleware(
  cartridgesDir: string = DEFAULT_CARTRIDGES_DIR,
): (req: IncomingMessage, res: ServerResponse, next: () => void) => void {
  return (req, res, next) => {
    const reqPath = (req.url ?? "").split("?")[0];
    if (reqPath !== PING_PATH) {
      next();
      return;
    }

    if (req.method !== "GET") {
      res.statusCode = 405;
      res.setHeader("Allow", "GET");
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "method_not_allowed" }));
      return;
    }

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        app: "retrogenie-web",
        cartridges: listCartridgeSlugs(cartridgesDir),
      }),
    );
  };
}

export function devCartridgesPlugin(options: DevCartridgesOptions = {}): Plugin {
  const cartridgesDir = options.cartridgesDir ?? DEFAULT_CARTRIDGES_DIR;

  return {
    name: "retrogenie-dev-cartridges",
    apply: "serve",
    resolveId(id) {
      if (id === VIRTUAL_CARTRIDGES_ID) {
        return RESOLVED_VIRTUAL_CARTRIDGES_ID;
      }
      return undefined;
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_CARTRIDGES_ID) {
        return undefined;
      }
      const slugs = listCartridgeSlugs(cartridgesDir);
      const loaderEntries = slugs.map((slug) => {
        const entryPath = path.join(cartridgesDir, slug, "index.ts").split(path.sep).join("/");
        const importTarget = entryPath.startsWith("/") ? `/@fs${entryPath}` : entryPath;
        return `  ${JSON.stringify(slug)}: () => import(${JSON.stringify(importTarget)}),`;
      });
      return [
        `export const cartridgeSlugs = ${JSON.stringify(slugs)};`,
        `export const cartridgeLoaders = {\n${loaderEntries.join("\n")}\n};`,
      ].join("\n");
    },
    configureServer(server) {
      server.middlewares.use(createPingMiddleware(cartridgesDir));
      // A cartridge scaffolded while the server runs must show up without a restart.
      server.watcher.add(cartridgesDir);
      const refresh = (file: string) => {
        const rel = path.relative(cartridgesDir, file);
        if (rel.startsWith("..") || rel.split(path.sep).length > 2) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_VIRTUAL_CARTRIDGES_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: "full-reload" });
      };
      server.watcher.on("add", refresh);
      server.watcher.on("unlink", refresh);
      server.watcher.on("addDir", refresh);
      server.watcher.on("unlinkDir", refresh);
    },
  };
}
