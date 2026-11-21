// Tests for the open-link controller (design C9). Every effect is a fake; nothing boots.
// Spec: cartridge-format, task 1.7. Requirements 3.9, 3.10, 4.6 to 4.9, 4.12.
import {
  buildFragmentLink,
  decodeCartridge,
  encodeCartridge,
  toShareText,
} from "@retrogenie/cartridge";
import { describe, expect, it, vi } from "vitest";
import { failedButtons, type OpenLinkDeps, openLink, previewButtons } from "./open-link";
import { listShelf, type ShelfStorage, saveToShelf } from "./shelf";
import { loadLegacySeeds } from "./test-helpers/legacy-seed";

const PATH_AND_SEARCH = "/play?mode=a&x=1";
const BROKEN_LINE = "This cartridge is broken or too big. Try a new link?";
const NEWER_LINE = "Update the app to play this cartridge.";

const seed = loadLegacySeeds().seeds.find((entry) => entry.id === "crypt-crawler");
if (!seed) throw new Error("seed crypt-crawler is missing");

const encoded = encodeCartridge({ recipe: seed.recipe });
if (!encoded.ok) throw new Error("seed must encode");
const envelopeBytes = encoded.value.bytes;
const encodedId = encoded.value.id;
const shareText = toShareText(envelopeBytes);
const goodHash = `#c=${shareText}`;

// A legal envelope that claims a format version this app does not know.
function newerVersionHash(): string {
  const bytes = new Uint8Array(envelopeBytes);
  bytes[3] = 2;
  return `#c=${toShareText(bytes)}`;
}

function setup(hash: string, overrides: Partial<OpenLinkDeps> = {}) {
  const replaceUrl = vi.fn<(url: string) => void>();
  const decode = vi.fn((input: string) => decodeCartridge(input));
  const link = openLink({
    hash,
    pathAndSearch: PATH_AND_SEARCH,
    decode,
    replaceUrl,
    ...overrides,
  });
  return { link, replaceUrl, decode };
}

function memoryStorage(): ShelfStorage {
  const data = new Map<string, string>();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
    keys: () => [...data.keys()],
  };
}

describe("the buttons", () => {
  it("the preview has exactly Play, Save to shelf, and Close (R4.6)", () => {
    expect(previewButtons()).toEqual(["Play", "Save to shelf", "Close"]);
  });

  it("the failure line has exactly Close (R4.8)", () => {
    expect(failedButtons()).toEqual(["Close"]);
  });
});

describe("no fragment", () => {
  it.each([
    ["an empty hash", ""],
    ["a bare #", "#"],
    ["another fragment", "#other=1"],
  ])("%s is idle and touches nothing", (_name, hash) => {
    const { link, replaceUrl, decode } = setup(hash);
    expect(link.state).toEqual({ kind: "idle" });
    expect(decode).not.toHaveBeenCalled();
    expect(replaceUrl).not.toHaveBeenCalled();
    expect(link.play()).toBeNull();
  });
});

describe("a good link", () => {
  it("is a preview of the decoded cartridge, with nothing booted", () => {
    const { link, decode } = setup(goodHash);
    expect(link.state.kind).toBe("preview");
    if (link.state.kind === "preview") {
      expect(link.state.cartridge.recipe.title).toBe(seed.recipe.title);
      expect(link.state.id).toBe(encodedId);
    }
    expect(decode).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenCalledWith(shareText);
  });

  it("returns the cartridge from play() once and null after (R4.7)", () => {
    const { link } = setup(goodHash);
    const first = link.play();
    expect(first?.recipe.title).toBe(seed.recipe.title);
    expect(link.play()).toBeNull();
    expect(link.play()).toBeNull();
  });

  it("removes the fragment once, with the path and search only (R4.9)", () => {
    const { replaceUrl } = setup(goodHash);
    expect(replaceUrl).toHaveBeenCalledTimes(1);
    expect(replaceUrl).toHaveBeenCalledWith(PATH_AND_SEARCH);
  });

  it("swallows a replaceUrl that throws and still shows the preview", () => {
    const { link } = setup(goodHash, {
      replaceUrl: () => {
        throw new Error("sandboxed");
      },
    });
    expect(link.state.kind).toBe("preview");
    expect(link.play()).not.toBeNull();
  });

  it("keeps the preview after the player saves the whole cartridge to the shelf (R4.12)", () => {
    const { link } = setup(goodHash);
    const state = link.state;
    if (state.kind !== "preview") throw new Error("expected a preview");
    const storage = memoryStorage();
    expect(saveToShelf(storage, state.cartridge)).toEqual({ ok: true, value: state.id });
    expect(listShelf(storage).entries).toHaveLength(1);
    expect(link.state.kind).toBe("preview");
    expect(link.play()).not.toBeNull();
  });
});

describe("dismiss (Close)", () => {
  it("from a preview gives idle, and a later play() boots nothing", () => {
    const { link } = setup(goodHash);
    link.dismiss();
    expect(link.state).toEqual({ kind: "idle" });
    expect(link.play()).toBeNull();
  });

  it("from a failure line gives idle", () => {
    const { link } = setup("#c=");
    expect(link.state.kind).toBe("failed");
    link.dismiss();
    expect(link.state).toEqual({ kind: "idle" });
    expect(link.play()).toBeNull();
  });

  it("from idle is harmless", () => {
    const { link } = setup("");
    expect(() => link.dismiss()).not.toThrow();
    expect(link.state).toEqual({ kind: "idle" });
  });

  it("twice is harmless", () => {
    const { link } = setup(goodHash);
    link.dismiss();
    expect(() => link.dismiss()).not.toThrow();
    expect(link.state).toEqual({ kind: "idle" });
    expect(link.play()).toBeNull();
  });

  it("after play() does not boot a second time", () => {
    const { link } = setup(goodHash);
    expect(link.play()).not.toBeNull();
    link.dismiss();
    expect(link.play()).toBeNull();
  });

  it("saves nothing and does not touch the address again", () => {
    const { link, replaceUrl, decode } = setup(goodHash);
    link.dismiss();
    expect(replaceUrl).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenCalledTimes(1);
  });
});

describe("a link that cannot be opened", () => {
  const cases: ReadonlyArray<readonly [string, () => string, string]> = [
    ["an empty #c=", () => "#c=", BROKEN_LINE],
    ["garbage text", () => "#c=!!!not base64!!!", BROKEN_LINE],
    ["bytes that are not a cartridge", () => "#c=AAAA", BROKEN_LINE],
    ["a newer format version", newerVersionHash, NEWER_LINE],
  ];

  it.each(cases)("%s shows the exact friendly line and no cartridge", (_name, hash, line) => {
    const { link, replaceUrl } = setup(hash());
    expect(link.state).toEqual({ kind: "failed", line });
    expect("cartridge" in link.state).toBe(false);
    expect(link.play()).toBeNull();
    expect(replaceUrl).toHaveBeenCalledTimes(1);
    expect(replaceUrl).toHaveBeenCalledWith(PATH_AND_SEARCH);
  });

  it("swallows a replaceUrl that throws and still shows the line", () => {
    const { link } = setup("#c=", {
      replaceUrl: () => {
        throw new Error("sandboxed");
      },
    });
    expect(link.state).toEqual({ kind: "failed", line: BROKEN_LINE });
  });

  it("never shows a code, a stack, or cartridge text in the line", () => {
    const { link } = setup("#c=!!!");
    if (link.state.kind !== "failed") throw new Error("expected a failure");
    expect(link.state.line).not.toMatch(/bad_encoding|too_large|not_a_cartridge|Error/);
  });
});

describe("building the link the player opens", () => {
  it("opens the link that buildFragmentLink makes", () => {
    const url = buildFragmentLink("https://example.com/play", shareText);
    const { link } = setup(url.slice(url.indexOf("#")));
    expect(link.state.kind).toBe("preview");
  });
});
