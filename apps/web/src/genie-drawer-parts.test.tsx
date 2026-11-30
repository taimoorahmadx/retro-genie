// D-125 follow-up: the drawer clears the wish when it is sent, shows that the genie is working,
// and keeps a long reply inside its own scroll area.
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { WishOutcome } from "./genie-client";
import { GenieReplyArea, SendGlyph } from "./genie-drawer-parts";
import { shouldRestoreWish } from "./genie-drawer-state";

const recipe = {} as never;
const unchanged = (reason: "empty" | "offline" | "refused" | "failed"): WishOutcome => ({
  changed: false,
  recipe,
  say: "x",
  reason,
});

describe("shouldRestoreWish", () => {
  it("puts the wish back when it never reached the genie", () => {
    expect(shouldRestoreWish(unchanged("failed"))).toBe(true);
    expect(shouldRestoreWish(unchanged("offline"))).toBe(true);
  });
  it("does not put it back when the genie answered", () => {
    expect(shouldRestoreWish(unchanged("refused"))).toBe(false);
    expect(shouldRestoreWish({ changed: true, recipe, say: "x", source: "genie", level: 1 })).toBe(
      false,
    );
  });
  it("puts it back when the runner returned nothing (a second send was refused)", () => {
    expect(shouldRestoreWish(null)).toBe(true);
  });
});

describe("GenieReplyArea", () => {
  it("renders nothing before the first wish", () => {
    const html = renderToStaticMarkup(<GenieReplyArea pending={false} wish={null} reply={null} />);
    expect(html).toBe("");
  });
  it("shows the wish that was sent, then the summoning line with animated dots", () => {
    const html = renderToStaticMarkup(
      <GenieReplyArea pending={true} wish="a maze with keys" reply={null} />,
    );
    expect(html).toContain("You wished");
    expect(html).toContain("a maze with keys");
    expect(html).toContain("Summoning");
    expect(html).toContain("genie-dots");
    expect(html).toContain("genie-line pending");
    expect(html).toContain('role="status"');
  });
  it("shows the reply and the offer once the genie answered, with no dots", () => {
    const html = renderToStaticMarkup(
      <GenieReplyArea
        pending={false}
        wish="a maze"
        reply={{ say: "Maze made!", offer: "Try lava next?" }}
      />,
    );
    expect(html).toContain("Maze made!");
    expect(html).toContain("Try lava next?");
    expect(html).not.toContain("genie-dots");
  });
  it("hides the offer while pending", () => {
    const html = renderToStaticMarkup(
      <GenieReplyArea pending={true} wish="a" reply={{ say: "old", offer: "old offer" }} />,
    );
    expect(html).not.toContain("old offer");
  });
  it("escapes the wish: it is player text", () => {
    const html = renderToStaticMarkup(
      <GenieReplyArea pending={false} wish={"<b>hi</b>"} reply={{ say: "ok" }} />,
    );
    expect(html).not.toContain("<b>hi</b>");
  });
});

describe("SendGlyph", () => {
  it("is the arrow when idle and a spinner while pending", () => {
    expect(renderToStaticMarkup(<SendGlyph pending={false} />)).not.toContain("genie-spinner");
    expect(renderToStaticMarkup(<SendGlyph pending={true} />)).toContain("genie-spinner");
  });
});
