/// <reference types="vitest/config" />
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { apiProxy } from "./vite-api-proxy.ts";
import { devCartridgesPlugin } from "./vite-dev-cartridges.ts";

// The shared .env lives at the repo root, two levels up. Only CLOUDFLARE_ and GEMINI_ names are read, and
// they are used by the dev proxy only (see vite-api-proxy.ts).
const REPO_ROOT = fileURLToPath(new URL("../..", import.meta.url));

// PWA manifest and service worker arrive in Phase 5 (docs/deferred.md).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, REPO_ROOT, ["CLOUDFLARE_", "GEMINI_"]);
  return {
    plugins: [
      react(),
      devCartridgesPlugin(),
      apiProxy({
        repoRoot: REPO_ROOT,
        accountId: env.CLOUDFLARE_ACCOUNT_ID,
        apiToken: env.CLOUDFLARE_API_TOKEN,
        geminiApiKey: env.GEMINI_API_KEY,
      }),
    ],
    test: {
      // size-fns-wiring.test.ts reads styles.css with ?raw. Vitest returns an empty string for CSS
      // unless the file is listed here.
      css: { include: [/styles\.css/] },
    },
    server: {
      // Lets templates/ at the repo root load through import.meta.glob in dev.
      fs: { allow: ["../.."] },
      allowedHosts: true,
    },
  };
});
