// Placeholder so the package test run has a passing test before real tests land.
// Delete this file when the first real test is added (task 2.1).
import { describe, expect, it } from "vitest";
import * as consoleApi from "./index";

describe("@retrogenie/console placeholder", () => {
  it("loads the public entry point with no exports yet", () => {
    expect(Object.keys(consoleApi)).toEqual([]);
  });
});
