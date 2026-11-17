import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// PWA manifest and service worker arrive in Phase 5 (docs/deferred.md).
export default defineConfig({
  plugins: [react()],
  server: {
    // Lets templates/ at the repo root load through import.meta.glob in dev.
    fs: { allow: ["../.."] },
  },
});
