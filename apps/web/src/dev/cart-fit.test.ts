import { describe, expect, it } from "vitest";
import { CHROME_HEIGHT, CONSOLE_HEIGHT, CONSOLE_WIDTH, fitScale } from "./cart-fit";

describe("fitScale", () => {
  it("keeps full size when the window is big enough", () => {
    expect(fitScale(1600, CONSOLE_HEIGHT + CHROME_HEIGHT + 200)).toBe(1);
  });
  it("shrinks to fit a short window, keeping the console's proportions", () => {
    const height = (CONSOLE_HEIGHT + CHROME_HEIGHT) / 2;
    expect(fitScale(1600, height)).toBeCloseTo((height - CHROME_HEIGHT) / CONSOLE_HEIGHT, 5);
  });
  it("shrinks to fit a narrow window", () => {
    expect(fitScale(CONSOLE_WIDTH / 2, 5000)).toBeCloseTo(0.5, 5);
  });
  it("never goes below 0.3 or to a bad number, even for a zero-size window", () => {
    expect(fitScale(10, 10)).toBe(0.3);
    expect(fitScale(0, 0)).toBe(0.3);
    expect(Number.isFinite(fitScale(Number.NaN, 400))).toBe(true);
  });
});
