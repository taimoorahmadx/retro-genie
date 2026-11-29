import { defineConfig } from "vitest/config";

// Property tests run hundreds of renders each; under parallel full-suite load they
// can exceed vitest's 5000 ms default, which is a timing artifact, not a failure.
export default defineConfig({
  test: {
    passWithNoTests: true,
    exclude: ["**/node_modules/**", "**/dist/**", ".worktrees/**", ".agents/**"],
    testTimeout: 30000,
    bail: 1,
    // size-fns-wiring.test.ts reads apps/web styles.css with ?raw. Vitest returns an empty string for CSS
    // unless the file is listed here, and the root run does not load apps/web/vite.config.ts.
    css: { include: [/styles\.css/] },
  },
});
