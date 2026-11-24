// D-112: the badge shows only for origin "genie".
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GENIE_MADE_LINE, GenieBadge, genieBadgeLine } from "./genie-badge";

describe("GenieBadge", () => {
  it("renders the line for origin genie", () => {
    const html = renderToStaticMarkup(<GenieBadge genie={{ origin: "genie" }} />);
    expect(html).toContain(GENIE_MADE_LINE);
    expect(html).not.toContain("<button");
  });
  it("renders nothing without meta", () => {
    expect(renderToStaticMarkup(<GenieBadge genie={null} />)).toBe("");
    expect(renderToStaticMarkup(<GenieBadge genie={undefined} />)).toBe("");
  });
  it("renders nothing for any other origin", () => {
    const other = { origin: "human" } as unknown as { origin: "genie" };
    expect(genieBadgeLine(other)).toBeNull();
    expect(renderToStaticMarkup(<GenieBadge genie={other} />)).toBe("");
  });
  it("uses a short line a child can read", () => {
    expect(GENIE_MADE_LINE.length).toBeLessThanOrEqual(20);
  });
});
