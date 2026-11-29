import { fileURLToPath } from "node:url";
import { register } from "tsx/esm/api";

register();

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
if (!process.env.RETROGENIE_ROOT) {
  process.env.RETROGENIE_ROOT = repoRoot;
}

await import(new URL("../src/server.ts", import.meta.url).href);

