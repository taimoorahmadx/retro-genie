// Spec: arcade-shelf, task 5.1. Requirement 10.9 (design C4): the dev-proxy FORMAT_REMINDER shows
// library ids of the new Asset_Library (`<group>.<name>`), not the old `<templateId>.<id>` form.
// The constant is not exported, so the test reads the file text.
import { describe, expect, it } from "vitest";
import proxySource from "../../api/src/old-path-format.ts?raw";

const reminder = (): string => {
  const start = proxySource.indexOf("const FORMAT_REMINDER = `");
  expect(start).toBeGreaterThanOrEqual(0);
  const end = proxySource.indexOf("`;", start);
  expect(end).toBeGreaterThan(start);
  return proxySource.slice(start, end);
};

describe("FORMAT_REMINDER in apps/api/src/old-path-format.ts", () => {
  it("uses ghost.float and crypt.wall as its example ids", () => {
    const text = reminder();
    expect(text).toContain('"ghost.float"');
    expect(text).toContain('"crypt.wall"');
  });

  it("no longer uses the legacy template-prefixed example ids", () => {
    const text = reminder();
    expect(text).not.toContain("crypt-crawler.ghost_art");
    expect(text).not.toContain("cat-pizza-race.wall_tile");
  });

  it("talks about a group prefix, not a template prefix", () => {
    const text = reminder();
    expect(text).toContain("group prefix");
    expect(text).not.toContain("template prefix");
  });
});
