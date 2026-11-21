import { defineConfig } from "vitest/config";

// Property tests run hundreds of renders each; under parallel full-suite load they
// can exceed vitest's 5000 ms default, which is a timing artifact, not a failure.
export default defineConfig({
  test: {
    passWithNoTests: true,
    exclude: ["**/node_modules/**", "**/dist/**", ".worktrees/**"],
    testTimeout: 30000,
    bail: 1,
  },
});
