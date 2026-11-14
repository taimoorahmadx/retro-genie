// Smoke test for the base fast-check arbitraries: samples each one with a fixed
// seed and checks every value stays in its documented range. Later property
// tests (CR-P2, CR-P13, CR-P14, CR-P15, CR-P17, CR-P21, CR-P23) rely on these ranges.
// Spec: console-runtime, tasks 2.2, 5.3, 8.2, and 9.4. Requirements 7.2, 7.4, 7.5, 7.6, 8.2,
// 9.1, 11.2, 11.7, 12.2.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  type AudioCommand,
  CELL_HOLD,
  CELL_REST,
  type Instrument,
  type SoundBank,
} from "../audio/types";
import { GLYPHS, isRenderableText } from "../font";
import { BUTTON_ORDER } from "../input";
import { LIMITS } from "../limits";
import { checkScene, type Scene, type SceneIssueCode } from "../scene";
import {
  arbAnyScene,
  arbAnySoundBank,
  arbAudioCommandLog,
  arbBackgroundScene,
  arbButtonLog,
  arbButtons,
  arbBytes,
  arbCrowdedScene,
  arbFramebuffer,
  arbHud,
  arbInt32,
  arbLatchScript,
  arbOffset,
  arbOnScreenPos16,
  arbOverlappingPair,
  arbPalette,
  arbScroll,
  arbSfxLog,
  arbShade,
  arbSoundBank,
  arbSpritePos,
  arbTileBank,
  arbTileBytes,
  arbTilePixels,
  arbU32,
} from "./arbitraries";
import * as testingIndex from "./index";

const SAMPLES = 2_000;
const INT32_MIN = -2_147_483_648;
const INT32_MAX = 2_147_483_647;
const U32_MAX = 4_294_967_295;
const FX_FAST_PATH_BOUNDARY = 67_108_864;

// A fixed seed keeps the smoke test deterministic across runs.
function sample<T>(arb: fc.Arbitrary<T>, numRuns = SAMPLES): T[] {
  return fc.sample(arb, { seed: 42, numRuns });
}

describe("arbShade", () => {
  it("yields integer shades 0 to 3 and covers all four", () => {
    const values = sample(arbShade);
    for (const v of values) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(LIMITS.shadeCount - 1);
    }
    expect(new Set(values)).toEqual(new Set([0, 1, 2, 3]));
  });
});

describe("arbInt32", () => {
  it("yields integers in the int32 range", () => {
    for (const v of sample(arbInt32)) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(INT32_MIN);
      expect(v).toBeLessThanOrEqual(INT32_MAX);
    }
  });

  it("is biased to the int32 edges", () => {
    const values = new Set(sample(arbInt32));
    expect(values.has(INT32_MIN)).toBe(true);
    expect(values.has(INT32_MAX)).toBe(true);
    expect(values.has(0)).toBe(true);
  });

  it("is biased to the 2^26 fxMul fast-path boundaries", () => {
    // fxMul switches paths at a magnitude of 2^26 (design, fixed-point section).
    const nearBoundary = sample(arbInt32).filter(
      (v) => Math.abs(Math.abs(v) - FX_FAST_PATH_BOUNDARY) <= 1,
    );
    expect(nearBoundary.some((v) => v > 0)).toBe(true);
    expect(nearBoundary.some((v) => v < 0)).toBe(true);
  });
});

describe("arbU32", () => {
  it("yields integers from 0 to 2^32 - 1", () => {
    for (const v of sample(arbU32)) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(U32_MAX);
    }
  });

  it("reaches values above the int32 range", () => {
    expect(sample(arbU32).some((v) => v > INT32_MAX)).toBe(true);
  });
});

describe("arbBytes(n)", () => {
  it.each([0, 1, 16, LIMITS.framebufferSize])("yields a Uint8Array of exactly %i bytes", (n) => {
    for (const bytes of sample(arbBytes(n), 20)) {
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBe(n);
    }
  });

  it("fills bytes across the full 0 to 255 range", () => {
    const seen = new Set<number>();
    for (const bytes of sample(arbBytes(64), 200)) {
      for (const b of bytes) seen.add(b);
    }
    expect(Math.min(...seen)).toBe(0);
    expect(Math.max(...seen)).toBe(255);
  });
});

describe("arbButtons", () => {
  it("yields 8-bit button masks from 0 to 255", () => {
    const values = sample(arbButtons);
    for (const v of values) {
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual((1 << LIMITS.buttonCount) - 1);
    }
    expect(values.some((v) => v === 0)).toBe(true);
    expect(values.some((v) => v > 0)).toBe(true);
  });
});

describe("arbButtonLog", () => {
  it("yields a Uint8Array of one mask per frame within the replay frame limit", () => {
    for (const log of sample(arbButtonLog, 200)) {
      expect(log).toBeInstanceOf(Uint8Array);
      expect(log.length).toBeLessThanOrEqual(LIMITS.replayFramesMax);
    }
  });

  it("produces logs of more than one length, including non-empty ones", () => {
    const lengths = new Set(sample(arbButtonLog, 200).map((log) => log.length));
    expect(lengths.size).toBeGreaterThan(1);
    expect([...lengths].some((n) => n > 0)).toBe(true);
  });
});

// arbLatchScript (task 5.3) yields an array of events that a property test replays
// against the input latch: { kind: "down", source, button }, { kind: "up", source },
// { kind: "releaseAll" }, and { kind: "sample" }. Sources come from a small pool so
// repeated downs, slides, and ups of live sources are common.
describe("arbLatchScript", () => {
  const scripts = sample(arbLatchScript, 500);
  const events = scripts.flat();

  it("yields arrays of events with valid fields", () => {
    for (const script of scripts) {
      expect(Array.isArray(script)).toBe(true);
      for (const e of script) {
        expect(["down", "up", "releaseAll", "sample"]).toContain(e.kind);
        if (e.kind === "down") {
          expect(typeof e.source).toBe("string");
          expect(e.source.length).toBeGreaterThan(0);
          expect(BUTTON_ORDER).toContain(e.button);
        }
        if (e.kind === "up") {
          expect(typeof e.source).toBe("string");
          expect(e.source.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("produces empty and non-empty scripts of bounded length", () => {
    expect(scripts.some((s) => s.length === 0)).toBe(true);
    expect(scripts.some((s) => s.length > 0)).toBe(true);
    for (const script of scripts) expect(script.length).toBeLessThanOrEqual(200);
  });

  it("uses all four event kinds", () => {
    expect(new Set(events.map((e) => e.kind))).toEqual(
      new Set(["down", "up", "releaseAll", "sample"]),
    );
  });

  it("draws sources from a small pool", () => {
    const sources = new Set<string>();
    for (const e of events) {
      if (e.kind === "down" || e.kind === "up") sources.add(e.source);
    }
    expect(sources.size).toBeGreaterThan(1);
    expect(sources.size).toBeLessThanOrEqual(12);
  });

  it("covers every button in down events", () => {
    const buttons = new Set<string>();
    for (const e of events) {
      if (e.kind === "down") buttons.add(e.button);
    }
    expect(buttons).toEqual(new Set(BUTTON_ORDER));
  });

  it("includes a repeated down from one source on the same button", () => {
    const repeated = scripts.some((script) => {
      const lastButton = new Map<string, string>();
      for (const e of script) {
        if (e.kind === "down") {
          if (lastButton.get(e.source) === e.button) return true;
          lastButton.set(e.source, e.button);
        } else if (e.kind === "up" || e.kind === "releaseAll") {
          if (e.kind === "up") lastButton.delete(e.source);
          else lastButton.clear();
        }
      }
      return false;
    });
    expect(repeated).toBe(true);
  });

  it("includes a down from a source that is already down on another button", () => {
    const slide = scripts.some((script) => {
      const lastButton = new Map<string, string>();
      for (const e of script) {
        if (e.kind === "down") {
          const prev = lastButton.get(e.source);
          if (prev !== undefined && prev !== e.button) return true;
          lastButton.set(e.source, e.button);
        } else if (e.kind === "up") {
          lastButton.delete(e.source);
        } else if (e.kind === "releaseAll") {
          lastButton.clear();
        }
      }
      return false;
    });
    expect(slide).toBe(true);
  });

  it("includes an up that follows a down from the same source", () => {
    const matched = scripts.some((script) => {
      const down = new Set<string>();
      for (const e of script) {
        if (e.kind === "down") down.add(e.source);
        else if (e.kind === "up" && down.has(e.source)) return true;
      }
      return false;
    });
    expect(matched).toBe(true);
  });
});

// Tile arbitraries (task 6.1). Requirements 3.1, 3.3.
describe("arbTilePixels", () => {
  it("yields a Uint8Array of 64 shades from 0 to 3 and covers all four", () => {
    const seen = new Set<number>();
    for (const pixels of sample(arbTilePixels, 200)) {
      expect(pixels).toBeInstanceOf(Uint8Array);
      expect(pixels.length).toBe(LIMITS.tileSize * LIMITS.tileSize);
      for (const p of pixels) {
        expect(p).toBeGreaterThanOrEqual(0);
        expect(p).toBeLessThanOrEqual(LIMITS.shadeCount - 1);
        seen.add(p);
      }
    }
    expect(seen).toEqual(new Set([0, 1, 2, 3]));
  });
});

describe("arbTileBytes", () => {
  it("yields a Uint8Array of one tile's bytes across the full 0 to 255 range", () => {
    const seen = new Set<number>();
    for (const bytes of sample(arbTileBytes, 200)) {
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes.length).toBe(LIMITS.tileBytes);
      for (const b of bytes) seen.add(b);
    }
    expect(Math.min(...seen)).toBe(0);
    expect(Math.max(...seen)).toBe(255);
  });
});

describe("arbTileBank(n)", () => {
  it.each([0, 1, 4, LIMITS.tileBankMax])("yields a Uint8Array of exactly %i tiles", (n) => {
    for (const bank of sample(arbTileBank(n), 10)) {
      expect(bank).toBeInstanceOf(Uint8Array);
      expect(bank.length).toBe(LIMITS.tileBytes * n);
    }
  });
});
// Framebuffer and palette arbitraries (task 6.3). Requirements 2.5, 2.7.
describe("arbFramebuffer", () => {
  it("yields a Uint8Array of 23,040 shades from 0 to 3 and covers all four", () => {
    const seen = new Set<number>();
    for (const fb of sample(arbFramebuffer, 20)) {
      expect(fb).toBeInstanceOf(Uint8Array);
      expect(fb.length).toBe(LIMITS.framebufferSize);
      // One assertion per buffer: per-pixel expect calls over 20 x 23,040 values are too slow.
      let min = Number.POSITIVE_INFINITY;
      let max = Number.NEGATIVE_INFINITY;
      for (let i = 0; i < fb.length; i++) {
        const v = fb[i] as number;
        if (v < min) min = v;
        if (v > max) max = v;
        seen.add(v);
      }
      expect(min).toBeGreaterThanOrEqual(0);
      expect(max).toBeLessThanOrEqual(LIMITS.shadeCount - 1);
    }
    expect(seen).toEqual(new Set([0, 1, 2, 3]));
  });
});
describe("arbPalette", () => {
  it("yields 4 integer colors from 0x000000 to 0xFFFFFF", () => {
    for (const palette of sample(arbPalette, 200)) {
      expect(palette.length).toBe(LIMITS.shadeCount);
      for (const c of palette) {
        expect(Number.isInteger(c)).toBe(true);
        expect(c).toBeGreaterThanOrEqual(0);
        expect(c).toBeLessThanOrEqual(0xffffff);
      }
    }
  });
  it("yields more than one distinct palette", () => {
    const keys = new Set(sample(arbPalette, 50).map((p) => p.join(",")));
    expect(keys.size).toBeGreaterThan(1);
  });
});

// Scene arbitraries (task 8.2). Requirements 4.4, 4.7, 5.3, 5.6.
const SAMPLE_TIMEOUT_MS = 60_000;
const HUD_CELLS = LIMITS.screenTilesX * LIMITS.screenTilesY;
const HUD_TILE_BASE = 0x100;
const HUD_GLYPH_BASE = 0x200;

function isHudTile(cell: number): boolean {
  return cell >= HUD_TILE_BASE && cell <= 0x1ff;
}
function isHudGlyph(cell: number): boolean {
  return cell >= HUD_GLYPH_BASE && cell <= 0x25f;
}
function tileCountOf(scene: Scene): number {
  return scene.tiles.length / LIMITS.tileBytes;
}
// Samples are drawn once per describe block: full-size maps make repeated sampling slow.
function lazy<T>(make: () => T): () => T {
  let cached: { value: T } | undefined;
  return () => {
    cached ??= { value: make() };
    return cached.value;
  };
}
// Counts, for each screen line, the sprites among the first spritesPerScreen that the
// renderer would call eligible there (design section 5).
function maxEligibleOnALine(scene: Scene): number {
  const perLine = new Array<number>(LIMITS.screenHeight).fill(0);
  for (const s of scene.sprites.slice(0, LIMITS.spritesPerScreen)) {
    if (!(s.x < LIMITS.screenWidth && s.x + LIMITS.tileSize > 0)) continue;
    for (let line = s.y; line < s.y + LIMITS.tileSize; line++) {
      if (line >= 0 && line < LIMITS.screenHeight) perLine[line] = (perLine[line] ?? 0) + 1;
    }
  }
  return Math.max(0, ...perLine);
}

describe("scene arbitraries are re-exported from the testing index", () => {
  it.each([
    ["arbSpritePos", arbSpritePos],
    ["arbOnScreenPos16", arbOnScreenPos16],
    ["arbOverlappingPair", arbOverlappingPair],
    ["arbHud", arbHud],
    ["arbBackgroundScene", arbBackgroundScene],
    ["arbScroll", arbScroll],
    ["arbOffset", arbOffset],
    ["arbCrowdedScene", arbCrowdedScene],
    ["arbAnyScene", arbAnyScene],
  ] as const)("%s", (name, arb) => {
    expect((testingIndex as Record<string, unknown>)[name]).toBe(arb);
  });
  it("arbGlyphText", () => {
    expect(testingIndex.arbGlyphText).toBeDefined();
  });
});

describe("arbSpritePos", () => {
  const values = sample(arbSpritePos);
  it("yields integer x in -16..175 and y in -16..159", () => {
    for (const { x, y } of values) {
      expect(Number.isInteger(x)).toBe(true);
      expect(Number.isInteger(y)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(-16);
      expect(x).toBeLessThanOrEqual(175);
      expect(y).toBeGreaterThanOrEqual(-16);
      expect(y).toBeLessThanOrEqual(159);
    }
  });
  it("reaches positions off every screen edge", () => {
    expect(values.some((p) => p.x < 0)).toBe(true);
    expect(values.some((p) => p.x >= LIMITS.screenWidth)).toBe(true);
    expect(values.some((p) => p.y < 0)).toBe(true);
    expect(values.some((p) => p.y >= LIMITS.screenHeight)).toBe(true);
    expect(values.some((p) => p.x >= 0 && p.x < LIMITS.screenWidth)).toBe(true);
  });
});

describe("arbOnScreenPos16", () => {
  const values = sample(arbOnScreenPos16);
  it("yields integer x in 0..144 and y in 0..128", () => {
    for (const { x, y } of values) {
      expect(Number.isInteger(x)).toBe(true);
      expect(Number.isInteger(y)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(144);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(128);
    }
  });
  it("yields more than one position", () => {
    expect(new Set(values.map((p) => `${p.x},${p.y}`)).size).toBeGreaterThan(1);
  });
});

describe("arbOverlappingPair", () => {
  const pairs = sample(arbOverlappingPair);
  it("yields [earlier, later] sprites with integer positions fully on screen", () => {
    for (const pair of pairs) {
      expect(pair).toHaveLength(2);
      for (const s of pair) {
        expect(Number.isInteger(s.x)).toBe(true);
        expect(Number.isInteger(s.y)).toBe(true);
        expect(s.x).toBeGreaterThanOrEqual(0);
        expect(s.x).toBeLessThanOrEqual(152);
        expect(s.y).toBeGreaterThanOrEqual(0);
        expect(s.y).toBeLessThanOrEqual(136);
      }
    }
  });
  it("uses tiles 0..3 and boolean flips", () => {
    for (const pair of pairs) {
      for (const s of pair) {
        expect(Number.isInteger(s.tile)).toBe(true);
        expect(s.tile).toBeGreaterThanOrEqual(0);
        expect(s.tile).toBeLessThanOrEqual(3);
        expect(typeof s.flipX).toBe("boolean");
        expect(typeof s.flipY).toBe("boolean");
      }
    }
  });
  it("places the two sprites so their 8 x 8 boxes overlap (|dx| < 8 and |dy| < 8)", () => {
    for (const [earlier, later] of pairs) {
      expect(Math.abs(later.x - earlier.x)).toBeLessThan(8);
      expect(Math.abs(later.y - earlier.y)).toBeLessThan(8);
    }
  });
  it("covers both offset signs on each axis, and both flip values", () => {
    const dxs = pairs.map(([a, b]) => b.x - a.x);
    const dys = pairs.map(([a, b]) => b.y - a.y);
    expect(dxs.some((d) => d < 0)).toBe(true);
    expect(dxs.some((d) => d > 0)).toBe(true);
    expect(dys.some((d) => d < 0)).toBe(true);
    expect(dys.some((d) => d > 0)).toBe(true);
    const all = pairs.flat();
    expect(all.some((s) => s.flipX)).toBe(true);
    expect(all.some((s) => !s.flipX)).toBe(true);
    expect(all.some((s) => s.flipY)).toBe(true);
    expect(all.some((s) => !s.flipY)).toBe(true);
  });
});

describe("arbHud", () => {
  const huds = sample(arbHud, 200);
  it("yields a Uint16Array of exactly 360 cells", () => {
    for (const hud of huds) {
      expect(hud).toBeInstanceOf(Uint16Array);
      expect(hud.length).toBe(HUD_CELLS);
    }
  });
  it("only yields valid cells: 0, 0x100..0x1FF, or 0x200..0x25F", () => {
    for (const hud of huds) {
      // One assertion per HUD: per-cell expect calls are too slow.
      const invalid = hud.findIndex((c) => !(c === 0 || isHudTile(c) || isHudGlyph(c)));
      expect(invalid).toBe(-1);
    }
  });
  it("makes empty, tile, and glyph cells all common", () => {
    let empty = 0;
    let tile = 0;
    let glyph = 0;
    for (const hud of huds) {
      for (const c of hud) {
        if (c === 0) empty++;
        else if (isHudTile(c)) tile++;
        else if (isHudGlyph(c)) glyph++;
      }
    }
    const total = huds.length * HUD_CELLS;
    expect(empty / total).toBeGreaterThanOrEqual(0.05);
    expect(tile / total).toBeGreaterThanOrEqual(0.05);
    expect(glyph / total).toBeGreaterThanOrEqual(0.05);
  });
});

describe("arbScroll", () => {
  const values = sample(arbScroll);
  it("yields integer x and y in -300..300", () => {
    for (const { x, y } of values) {
      expect(Number.isInteger(x)).toBe(true);
      expect(Number.isInteger(y)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(-300);
      expect(x).toBeLessThanOrEqual(300);
      expect(y).toBeGreaterThanOrEqual(-300);
      expect(y).toBeLessThanOrEqual(300);
    }
  });
  it("reaches negative and positive scrolls on both axes", () => {
    expect(values.some((v) => v.x < 0)).toBe(true);
    expect(values.some((v) => v.x > 0)).toBe(true);
    expect(values.some((v) => v.y < 0)).toBe(true);
    expect(values.some((v) => v.y > 0)).toBe(true);
  });
});

describe("arbOffset", () => {
  const values = sample(arbOffset);
  it("yields integer dx and dy in -20..20", () => {
    for (const { dx, dy } of values) {
      expect(Number.isInteger(dx)).toBe(true);
      expect(Number.isInteger(dy)).toBe(true);
      expect(dx).toBeGreaterThanOrEqual(-20);
      expect(dx).toBeLessThanOrEqual(20);
      expect(dy).toBeGreaterThanOrEqual(-20);
      expect(dy).toBeLessThanOrEqual(20);
    }
  });
  it("reaches negative and positive offsets on both axes", () => {
    expect(values.some((v) => v.dx < 0)).toBe(true);
    expect(values.some((v) => v.dx > 0)).toBe(true);
    expect(values.some((v) => v.dy < 0)).toBe(true);
    expect(values.some((v) => v.dy > 0)).toBe(true);
  });
});

describe("arbBackgroundScene", () => {
  const scenes = lazy(() => sample(arbBackgroundScene));
  it(
    "passes checkScene with no issues",
    () => {
      for (const scene of scenes()) {
        expect(checkScene(scene)).toEqual([]);
      }
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "has a background, no sprites, no HUD, zero scroll, and a backdrop of 0..3",
    () => {
      for (const scene of scenes()) {
        expect(scene.background).toBeDefined();
        expect(scene.sprites).toEqual([]);
        expect(scene.hud).toBeUndefined();
        expect(scene.background?.scrollX).toBe(0);
        expect(scene.background?.scrollY).toBe(0);
        expect(Number.isInteger(scene.backdrop)).toBe(true);
        expect(scene.backdrop).toBeGreaterThanOrEqual(0);
        expect(scene.backdrop).toBeLessThanOrEqual(3);
      }
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "uses a bank of a whole number of tiles, 1..256, and cells that name existing tiles",
    () => {
      for (const scene of scenes()) {
        expect(scene.tiles.length % LIMITS.tileBytes).toBe(0);
        const count = tileCountOf(scene);
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(LIMITS.tileBankMax);
        const cells = scene.background?.cells ?? new Uint8Array(0);
        let max = 0;
        for (let i = 0; i < cells.length; i++) {
          const c = cells[i] as number;
          if (c > max) max = c;
        }
        expect(max).toBeLessThan(count);
      }
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "sizes cells to widthTiles * heightTiles with integer sizes in 1..256",
    () => {
      for (const scene of scenes()) {
        const bg = scene.background;
        expect(bg).toBeDefined();
        if (!bg) continue;
        for (const n of [bg.widthTiles, bg.heightTiles]) {
          expect(Number.isInteger(n)).toBe(true);
          expect(n).toBeGreaterThanOrEqual(1);
          expect(n).toBeLessThanOrEqual(LIMITS.mapMaxTiles);
        }
        expect(bg.cells.length).toBe(bg.widthTiles * bg.heightTiles);
      }
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "mostly draws sizes of 1..32 but sometimes 33..256",
    () => {
      const sizes = scenes().map((s) => s.background);
      const large = sizes.filter((b) => b && (b.widthTiles > 32 || b.heightTiles > 32));
      expect(large.length).toBeGreaterThanOrEqual(1);
      expect(large.length / sizes.length).toBeLessThan(0.4);
      expect(large.length / sizes.length).toBeGreaterThan(0.01);
    },
    SAMPLE_TIMEOUT_MS,
  );
});

describe("arbCrowdedScene", () => {
  const scenes = lazy(() => sample(arbCrowdedScene));
  it(
    "yields 0..80 sprites at integer positions x -16..175 and y -16..159",
    () => {
      for (const scene of scenes()) {
        expect(scene.sprites.length).toBeLessThanOrEqual(80);
        for (const s of scene.sprites) {
          expect(Number.isInteger(s.x)).toBe(true);
          expect(Number.isInteger(s.y)).toBe(true);
          expect(s.x).toBeGreaterThanOrEqual(-16);
          expect(s.x).toBeLessThanOrEqual(175);
          expect(s.y).toBeGreaterThanOrEqual(-16);
          expect(s.y).toBeLessThanOrEqual(159);
          expect(typeof s.flipX).toBe("boolean");
          expect(typeof s.flipY).toBe("boolean");
        }
      }
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "uses a bank of 1..16 tiles and sprite tiles that exist in it",
    () => {
      for (const scene of scenes()) {
        expect(scene.tiles.length % LIMITS.tileBytes).toBe(0);
        const count = tileCountOf(scene);
        expect(count).toBeGreaterThanOrEqual(1);
        expect(count).toBeLessThanOrEqual(16);
        for (const s of scene.sprites) {
          expect(Number.isInteger(s.tile)).toBe(true);
          expect(s.tile).toBeGreaterThanOrEqual(0);
          expect(s.tile).toBeLessThan(count);
        }
      }
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "has no background and no HUD, and a backdrop of 0..3",
    () => {
      for (const scene of scenes()) {
        expect(scene.background).toBeUndefined();
        expect(scene.hud).toBeUndefined();
        expect(Number.isInteger(scene.backdrop)).toBe(true);
        expect(scene.backdrop).toBeGreaterThanOrEqual(0);
        expect(scene.backdrop).toBeLessThanOrEqual(3);
      }
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "only ever raises the two sprite-limit warnings in checkScene",
    () => {
      const allowed: SceneIssueCode[] = ["sprites_over_screen_limit", "sprites_over_line_limit"];
      for (const scene of scenes()) {
        for (const issue of checkScene(scene)) {
          expect(allowed).toContain(issue.code);
        }
      }
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "puts more than 40 sprites in at least 5% of scenes",
    () => {
      const list = scenes();
      const over = list.filter((s) => s.sprites.length > LIMITS.spritesPerScreen).length;
      expect(over / list.length).toBeGreaterThanOrEqual(0.05);
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "puts more than 10 eligible sprites on one line, among the first 40, in at least 5% of scenes",
    () => {
      const list = scenes();
      const crowded = list.filter((s) => maxEligibleOnALine(s) > LIMITS.spritesPerLine).length;
      expect(crowded / list.length).toBeGreaterThanOrEqual(0.05);
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "sometimes clusters many sprites in a narrow y band",
    () => {
      const clustered = scenes().some((s) => {
        if (s.sprites.length <= LIMITS.spritesPerLine) return false;
        const ys = s.sprites.map((sp) => sp.y);
        return Math.max(...ys) - Math.min(...ys) <= 32;
      });
      expect(clustered).toBe(true);
    },
    SAMPLE_TIMEOUT_MS,
  );
});

describe("arbAnyScene", () => {
  const scenes = lazy(() => sample(arbAnyScene));
  const codes = lazy(() => {
    const seen = new Set<SceneIssueCode>();
    for (const scene of scenes()) {
      for (const issue of checkScene(scene)) seen.add(issue.code);
    }
    return seen;
  });
  it.each([
    "sprite_tile_missing",
    "not_integer",
    "tile_bank_partial",
    "tile_bank_too_large",
    "background_size",
    "background_cells_length",
    "background_tile_missing",
    "hud_length",
    "hud_cell_invalid",
    "sprites_over_screen_limit",
  ] as const)(
    "produces scenes that checkScene reports as %s",
    (code) => {
      expect(codes().has(code)).toBe(true);
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "sometimes includes and sometimes omits the background and the HUD",
    () => {
      const list = scenes();
      expect(list.some((s) => s.background !== undefined)).toBe(true);
      expect(list.some((s) => s.background === undefined)).toBe(true);
      expect(list.some((s) => s.hud !== undefined)).toBe(true);
      expect(list.some((s) => s.hud === undefined)).toBe(true);
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "is mostly valid: a clear share of scenes have no issues, and a clear share have some",
    () => {
      const list = scenes();
      const clean = list.filter((s) => checkScene(s).length === 0).length;
      expect(clean / list.length).toBeGreaterThan(0.2);
      expect(clean).toBeLessThan(list.length);
    },
    SAMPLE_TIMEOUT_MS,
  );
  it(
    "always uses an integer backdrop of 0..3",
    () => {
      for (const scene of scenes()) {
        expect(Number.isInteger(scene.backdrop)).toBe(true);
        expect(scene.backdrop).toBeGreaterThanOrEqual(0);
        expect(scene.backdrop).toBeLessThanOrEqual(3);
      }
    },
    SAMPLE_TIMEOUT_MS,
  );
  it("samples 200 scenes within the default test timeout", () => {
    expect(sample(arbAnyScene, 200)).toHaveLength(200);
  });
});

describe("arbGlyphText (re-exported from the testing index)", () => {
  const texts = sample(testingIndex.arbGlyphText);
  it("yields only text that isRenderableText accepts", () => {
    for (const text of texts) expect(isRenderableText(text)).toBe(true);
  });
  it("draws every character from GLYPHS and stays within 40 characters", () => {
    const glyphSet = new Set<string>(GLYPHS);
    for (const text of texts) {
      const chars = Array.from(text);
      expect(chars.length).toBeLessThanOrEqual(40);
      expect(chars.every((ch) => glyphSet.has(ch))).toBe(true);
    }
  });
  it("includes the empty string and non-empty strings", () => {
    expect(texts.some((t) => t === "")).toBe(true);
    expect(texts.some((t) => t.length > 0)).toBe(true);
  });
});

// Audio arbitraries (task 9.4). Requirements 11.2, 11.7.
//
// Shapes pinned here, because CR-P19 (task 9.5) and CR-P20 (task 9.6) rely on them:
// - arbSoundBank: a SoundBank with every value inside the sound data limits, 1 to
//   sfxPerBankMax effects and 1 to musicPerBankMax patterns (never empty, so a property
//   test always has something to play).
// - arbAnySoundBank: a SoundBank typed value that may break any limit (out-of-range,
//   fractional, NaN, or infinite numbers; missing, extra, or empty items). The object shape
//   stays well formed: every list is an array, every instrument has all its fields, and every
//   pattern has 4 tracks. About a fifth or more of the draws are fully valid.
// - arbAudioCommandLog: one entry per frame, each entry the commands for that frame, so an
//   entry is the `commands` argument of one audioStep call. Indexes may be unknown.
// - arbSfxLog: the same shape, but every command is `play_sfx` with an integer index from 0 to
//   sfxPerBankMax - 1. The index does not depend on the bank. A property test reduces it with
//   `index % bank.sfx.length`, or lets audioStep ignore indexes that are not in the bank.
const AUDIO_SAMPLES = 300;
const AUDIO_TIMEOUT_MS = 60_000;

type CommandLog = readonly (readonly AudioCommand[])[];

function isIntIn(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

function instrumentsOf(bank: SoundBank): Instrument[] {
  return [
    ...bank.sfx.map((s) => s.instrument),
    ...bank.music.flatMap((p) => p.tracks.map((t) => t.instrument)),
  ];
}

function isValidInstrument(i: Instrument): boolean {
  return (
    isIntIn(i.volume, 0, LIMITS.volumeMax) &&
    [-1, 0, 1].includes(i.envelope.dir) &&
    isIntIn(i.envelope.period, 0, LIMITS.envelopePeriodMax) &&
    isIntIn(i.duty, 0, 3) &&
    i.wave.length === LIMITS.waveSamples &&
    i.wave.every((s) => isIntIn(s, 0, LIMITS.waveLevels - 1)) &&
    isIntIn(i.noiseMode, 0, 1) &&
    isIntIn(i.sweep.delta, -LIMITS.sweepDeltaMax, LIMITS.sweepDeltaMax) &&
    isIntIn(i.sweep.period, 0, LIMITS.sweepPeriodMax)
  );
}

function isValidBank(bank: SoundBank): boolean {
  return (
    bank.sfx.length <= LIMITS.sfxPerBankMax &&
    bank.music.length <= LIMITS.musicPerBankMax &&
    bank.sfx.every(
      (s) =>
        isIntIn(s.channel, 0, LIMITS.audioChannels - 1) &&
        isValidInstrument(s.instrument) &&
        s.steps.length >= 1 &&
        s.steps.length <= LIMITS.sfxStepsMax &&
        s.steps.every(
          (step) =>
            (step.pitch === CELL_REST || isIntIn(step.pitch, 0, LIMITS.pitchMax)) &&
            isIntIn(step.frames, 1, LIMITS.sfxStepFramesMax),
        ),
    ) &&
    bank.music.every(
      (p) =>
        isIntIn(p.rowFrames, 1, LIMITS.rowFramesMax) &&
        isIntIn(p.rows, 1, LIMITS.musicRowsMax) &&
        p.tracks.length === LIMITS.audioChannels &&
        p.tracks.every(
          (t) =>
            isValidInstrument(t.instrument) &&
            t.cells.length === p.rows &&
            t.cells.every((c) => isIntIn(c, CELL_REST, LIMITS.pitchMax)),
        ),
    )
  );
}

// Every number a bank holds, so a test can look for fractional and non-finite values.
function numbersOf(bank: SoundBank): number[] {
  const out: number[] = [];
  for (const i of instrumentsOf(bank)) {
    out.push(
      i.volume,
      i.envelope.dir,
      i.envelope.period,
      i.duty,
      i.noiseMode,
      i.sweep.delta,
      i.sweep.period,
      ...i.wave,
    );
  }
  for (const s of bank.sfx) {
    out.push(s.channel);
    for (const step of s.steps) out.push(step.pitch, step.frames);
  }
  for (const p of bank.music) {
    out.push(p.rowFrames, p.rows);
    for (const t of p.tracks) out.push(...t.cells);
  }
  return out;
}

// The shape the sequencer reads without guarding: arrays and objects exist, all numbers are
// numbers, and a pattern has 4 tracks.
// A plain boolean check: Array.isArray would narrow readonly arrays to any[].
function isArr(value: unknown): boolean {
  return Array.isArray(value);
}

function isWellFormed(bank: SoundBank): boolean {
  const instrumentOk = (i: Instrument): boolean =>
    typeof i === "object" &&
    i !== null &&
    typeof i.envelope === "object" &&
    i.envelope !== null &&
    typeof i.sweep === "object" &&
    i.sweep !== null &&
    isArr(i.wave);
  return (
    isArr(bank.sfx) &&
    isArr(bank.music) &&
    bank.sfx.every(
      (s) =>
        typeof s === "object" &&
        s !== null &&
        instrumentOk(s.instrument) &&
        isArr(s.steps) &&
        s.steps.every((step) => typeof step === "object" && step !== null),
    ) &&
    bank.music.every(
      (p) =>
        typeof p === "object" &&
        p !== null &&
        isArr(p.tracks) &&
        p.tracks.length === LIMITS.audioChannels &&
        p.tracks.every(
          (t) =>
            typeof t === "object" && t !== null && instrumentOk(t.instrument) && isArr(t.cells),
        ),
    ) &&
    numbersOf(bank).every((n) => typeof n === "number")
  );
}

function sfxLength(steps: readonly { frames: number }[]): number {
  return steps.reduce((sum, step) => sum + step.frames, 0);
}

const validBanks = lazy(() => sample(arbSoundBank, AUDIO_SAMPLES));
const anyBanks = lazy(() => sample(arbAnySoundBank, AUDIO_SAMPLES));

describe("audio arbitraries are re-exported from the testing index", () => {
  it.each([
    ["arbSoundBank", arbSoundBank],
    ["arbAnySoundBank", arbAnySoundBank],
    ["arbAudioCommandLog", arbAudioCommandLog],
    ["arbSfxLog", arbSfxLog],
  ] as const)("%s", (name, arb) => {
    expect((testingIndex as Record<string, unknown>)[name]).toBe(arb);
  });
});

describe("arbSoundBank", () => {
  it(
    "yields banks with every value inside the sound data limits",
    () => {
      for (const bank of validBanks()) {
        expect(isWellFormed(bank)).toBe(true);
        expect(isValidBank(bank)).toBe(true);
      }
    },
    AUDIO_TIMEOUT_MS,
  );
  it(
    "holds 1 to sfxPerBankMax effects and 1 to musicPerBankMax patterns, and the counts vary",
    () => {
      const banks = validBanks();
      for (const bank of banks) {
        expect(bank.sfx.length).toBeGreaterThanOrEqual(1);
        expect(bank.sfx.length).toBeLessThanOrEqual(LIMITS.sfxPerBankMax);
        expect(bank.music.length).toBeGreaterThanOrEqual(1);
        expect(bank.music.length).toBeLessThanOrEqual(LIMITS.musicPerBankMax);
      }
      expect(new Set(banks.map((b) => b.sfx.length)).size).toBeGreaterThan(3);
      expect(new Set(banks.map((b) => b.music.length)).size).toBeGreaterThan(2);
      expect(banks.some((b) => b.sfx.length >= 2)).toBe(true);
      expect(banks.some((b) => b.music.length >= 2)).toBe(true);
    },
    AUDIO_TIMEOUT_MS,
  );
  it(
    "uses all 4 channels for effects and every instrument setting",
    () => {
      const banks = validBanks();
      const channels = new Set(banks.flatMap((b) => b.sfx.map((s) => s.channel)));
      expect(channels).toEqual(new Set([0, 1, 2, 3]));
      const instruments = banks.flatMap(instrumentsOf);
      expect(new Set(instruments.map((i) => i.envelope.dir))).toEqual(new Set([-1, 0, 1]));
      expect(new Set(instruments.map((i) => i.duty))).toEqual(new Set([0, 1, 2, 3]));
      expect(new Set(instruments.map((i) => i.noiseMode))).toEqual(new Set([0, 1]));
      expect(instruments.some((i) => i.envelope.dir !== 0 && i.envelope.period > 0)).toBe(true);
      expect(instruments.some((i) => i.sweep.delta > 0 && i.sweep.period > 0)).toBe(true);
      expect(instruments.some((i) => i.sweep.delta < 0 && i.sweep.period > 0)).toBe(true);
      expect(instruments.some((i) => i.volume === 0)).toBe(true);
      expect(instruments.some((i) => i.volume === LIMITS.volumeMax)).toBe(true);
    },
    AUDIO_TIMEOUT_MS,
  );
  it(
    "gives effects rest steps, pitch steps, and several steps, with mostly short effects",
    () => {
      const sfx = validBanks().flatMap((b) => b.sfx);
      const steps = sfx.flatMap((s) => s.steps);
      expect(steps.some((s) => s.pitch === CELL_REST)).toBe(true);
      expect(steps.some((s) => s.pitch >= 0)).toBe(true);
      expect(sfx.some((s) => s.steps.length >= 2)).toBe(true);
      expect(sfx.some((s) => s.steps.length === 1)).toBe(true);
      // Long effects must stay possible, but most are short so a property run is fast.
      const short = sfx.filter((s) => sfxLength(s.steps) <= 60).length;
      expect(short / sfx.length).toBeGreaterThanOrEqual(0.5);
    },
    AUDIO_TIMEOUT_MS,
  );
  it(
    "gives patterns several rows, hold, rest, and pitch cells, and varied row lengths",
    () => {
      const patterns = validBanks().flatMap((b) => b.music);
      const cells = patterns.flatMap((p) => p.tracks.flatMap((t) => t.cells));
      expect(patterns.some((p) => p.rows >= 2)).toBe(true);
      expect(patterns.some((p) => p.rows === 1)).toBe(true);
      expect(cells.some((c) => c === CELL_HOLD)).toBe(true);
      expect(cells.some((c) => c === CELL_REST)).toBe(true);
      expect(cells.some((c) => c >= 0)).toBe(true);
      expect(new Set(patterns.map((p) => p.rowFrames)).size).toBeGreaterThan(3);
      expect(new Set(patterns.map((p) => p.rows)).size).toBeGreaterThan(3);
    },
    AUDIO_TIMEOUT_MS,
  );
  it(
    "reaches the edge values of the limits",
    () => {
      const banks = validBanks();
      const instruments = banks.flatMap(instrumentsOf);
      const steps = banks.flatMap((b) => b.sfx.flatMap((s) => s.steps));
      expect(instruments.some((i) => i.wave.some((s) => s === LIMITS.waveLevels - 1))).toBe(true);
      expect(instruments.some((i) => i.wave.some((s) => s === 0))).toBe(true);
      expect(steps.some((s) => s.frames === 1)).toBe(true);
      expect(steps.some((s) => s.pitch === 0)).toBe(true);
    },
    AUDIO_TIMEOUT_MS,
  );
});

describe("arbAnySoundBank", () => {
  it(
    "keeps the object shape well formed",
    () => {
      for (const bank of anyBanks()) expect(isWellFormed(bank)).toBe(true);
    },
    AUDIO_TIMEOUT_MS,
  );
  it(
    "is mostly broken but often valid: at least 20% of banks are fully valid, and some are not",
    () => {
      const banks = anyBanks();
      const valid = banks.filter(isValidBank).length;
      expect(valid / banks.length).toBeGreaterThanOrEqual(0.2);
      expect(valid).toBeLessThan(banks.length);
    },
    AUDIO_TIMEOUT_MS,
  );
  it(
    "produces fractional numbers and non-finite numbers",
    () => {
      const numbers = anyBanks().flatMap(numbersOf);
      expect(numbers.some((n) => Number.isFinite(n) && !Number.isInteger(n))).toBe(true);
      expect(numbers.some((n) => Number.isNaN(n))).toBe(true);
      expect(
        numbers.some((n) => n === Number.POSITIVE_INFINITY || n === Number.NEGATIVE_INFINITY),
      ).toBe(true);
    },
    AUDIO_TIMEOUT_MS,
  );
  it(
    "still produces ordinary, nonempty banks with effects and patterns",
    () => {
      const banks = anyBanks();
      expect(banks.some((b) => b.sfx.length > 0 && b.music.length > 0 && isValidBank(b))).toBe(
        true,
      );
    },
    AUDIO_TIMEOUT_MS,
  );

  // Each entry names one way a bank can break a limit or lose an item. Every way must show up
  // in the samples, so CR-P19 exercises the sequencer's clamping and its handling of gaps.
  const range = (n: number, min: number, max: number): boolean =>
    Number.isFinite(n) && (n < min || n > max);
  const DEFECTS: readonly (readonly [string, (bank: SoundBank) => boolean])[] = [
    ["more effects than sfxPerBankMax", (b) => b.sfx.length > LIMITS.sfxPerBankMax],
    ["more patterns than musicPerBankMax", (b) => b.music.length > LIMITS.musicPerBankMax],
    ["no effects", (b) => b.sfx.length === 0],
    ["no patterns", (b) => b.music.length === 0],
    ["an effect with no steps", (b) => b.sfx.some((s) => s.steps.length === 0)],
    [
      "an effect with more than sfxStepsMax steps",
      (b) => b.sfx.some((s) => s.steps.length > LIMITS.sfxStepsMax),
    ],
    [
      "a step with frames out of range",
      (b) => b.sfx.some((s) => s.steps.some((st) => range(st.frames, 1, LIMITS.sfxStepFramesMax))),
    ],
    [
      "a step with pitch out of range",
      (b) =>
        b.sfx.some((s) =>
          s.steps.some((st) => st.pitch !== CELL_REST && range(st.pitch, 0, LIMITS.pitchMax)),
        ),
    ],
    [
      "an effect on a channel that does not exist",
      (b) => b.sfx.some((s) => range(s.channel, 0, LIMITS.audioChannels - 1)),
    ],
    [
      "a wave that is not waveSamples long",
      (b) => instrumentsOf(b).some((i) => i.wave.length !== LIMITS.waveSamples),
    ],
    [
      "a wave sample out of range",
      (b) => instrumentsOf(b).some((i) => i.wave.some((s) => range(s, 0, LIMITS.waveLevels - 1))),
    ],
    [
      "a volume out of range",
      (b) => instrumentsOf(b).some((i) => range(i.volume, 0, LIMITS.volumeMax)),
    ],
    ["a duty out of range", (b) => instrumentsOf(b).some((i) => range(i.duty, 0, 3))],
    [
      "an envelope period out of range",
      (b) => instrumentsOf(b).some((i) => range(i.envelope.period, 0, LIMITS.envelopePeriodMax)),
    ],
    [
      "an envelope direction other than -1, 0, or 1",
      (b) => instrumentsOf(b).some((i) => range(i.envelope.dir, -1, 1)),
    ],
    [
      "a sweep delta out of range",
      (b) =>
        instrumentsOf(b).some((i) =>
          range(i.sweep.delta, -LIMITS.sweepDeltaMax, LIMITS.sweepDeltaMax),
        ),
    ],
    [
      "a sweep period out of range",
      (b) => instrumentsOf(b).some((i) => range(i.sweep.period, 0, LIMITS.sweepPeriodMax)),
    ],
    ["a noise mode out of range", (b) => instrumentsOf(b).some((i) => range(i.noiseMode, 0, 1))],
    [
      "a pattern with rows out of range",
      (b) => b.music.some((p) => range(p.rows, 1, LIMITS.musicRowsMax)),
    ],
    [
      "a pattern with rowFrames out of range",
      (b) => b.music.some((p) => range(p.rowFrames, 1, LIMITS.rowFramesMax)),
    ],
    [
      "a track with fewer cells than rows",
      (b) => b.music.some((p) => p.tracks.some((t) => t.cells.length < p.rows)),
    ],
    [
      "a track with more cells than rows",
      (b) => b.music.some((p) => p.tracks.some((t) => t.cells.length > p.rows)),
    ],
    [
      "a cell out of range",
      (b) =>
        b.music.some((p) =>
          p.tracks.some((t) => t.cells.some((c) => range(c, CELL_REST, LIMITS.pitchMax))),
        ),
    ],
  ];
  it.each(DEFECTS)(
    "produces banks with %s",
    (_name, hasDefect) => {
      expect(anyBanks().some(hasDefect)).toBe(true);
    },
    AUDIO_TIMEOUT_MS,
  );
});

describe("arbAudioCommandLog", () => {
  const logs = lazy(() => sample(arbAudioCommandLog, 500) as CommandLog[]);
  const commands = lazy(() => logs().flat(2));
  it("yields arrays of per-frame command arrays, at most 300 frames and 4 commands a frame", () => {
    for (const log of logs()) {
      expect(Array.isArray(log)).toBe(true);
      expect(log.length).toBeLessThanOrEqual(300);
      for (const frame of log) {
        expect(Array.isArray(frame)).toBe(true);
        expect(frame.length).toBeLessThanOrEqual(4);
      }
    }
  });
  it("yields only the four command types, with a numeric index where one is carried", () => {
    for (const cmd of commands()) {
      expect(["play_sfx", "play_music", "stop_music", "silence"]).toContain(cmd.type);
      if (cmd.type === "play_sfx") expect(typeof cmd.sfx).toBe("number");
      if (cmd.type === "play_music") expect(typeof cmd.music).toBe("number");
    }
  });
  it("uses all four command types", () => {
    expect(new Set(commands().map((c) => c.type))).toEqual(
      new Set(["play_sfx", "play_music", "stop_music", "silence"]),
    );
  });
  it("produces empty logs, non-empty logs, empty frames, and frames with several commands", () => {
    expect(logs().some((l) => l.length === 0)).toBe(true);
    expect(logs().some((l) => l.length >= 20)).toBe(true);
    const frames = logs().flat();
    expect(frames.some((f) => f.length === 0)).toBe(true);
    expect(frames.some((f) => f.length >= 2)).toBe(true);
  });
  it("keeps most frames quiet, so effects and music get time to play", () => {
    const frames = logs().flat();
    const quiet = frames.filter((f) => f.length === 0).length;
    expect(quiet / frames.length).toBeGreaterThanOrEqual(0.5);
  });
  it("names indexes that are in range, past the limits, negative, and not whole numbers", () => {
    const sfx = commands().flatMap((c) => (c.type === "play_sfx" ? [c.sfx] : []));
    const music = commands().flatMap((c) => (c.type === "play_music" ? [c.music] : []));
    expect(sfx.some((n) => isIntIn(n, 0, LIMITS.sfxPerBankMax - 1))).toBe(true);
    expect(sfx.some((n) => n >= LIMITS.sfxPerBankMax)).toBe(true);
    expect(sfx.some((n) => n < 0)).toBe(true);
    expect(sfx.some((n) => !Number.isInteger(n))).toBe(true);
    expect(music.some((n) => isIntIn(n, 0, LIMITS.musicPerBankMax - 1))).toBe(true);
    expect(music.some((n) => n >= LIMITS.musicPerBankMax)).toBe(true);
    expect(music.some((n) => n < 0)).toBe(true);
    expect(music.some((n) => !Number.isInteger(n))).toBe(true);
  });
  it("mostly names indexes that are in range", () => {
    const indexes = commands().flatMap((c) =>
      c.type === "play_sfx"
        ? [isIntIn(c.sfx, 0, LIMITS.sfxPerBankMax - 1)]
        : c.type === "play_music"
          ? [isIntIn(c.music, 0, LIMITS.musicPerBankMax - 1)]
          : [],
    );
    expect(indexes.filter(Boolean).length / indexes.length).toBeGreaterThanOrEqual(0.5);
  });
});

describe("arbSfxLog", () => {
  const logs = lazy(() => sample(arbSfxLog, 500) as CommandLog[]);
  const commands = lazy(() => logs().flat(2));
  it("yields arrays of per-frame command arrays, at most 200 frames and 3 commands a frame", () => {
    for (const log of logs()) {
      expect(Array.isArray(log)).toBe(true);
      expect(log.length).toBeLessThanOrEqual(200);
      for (const frame of log) {
        expect(Array.isArray(frame)).toBe(true);
        expect(frame.length).toBeLessThanOrEqual(3);
      }
    }
  });
  it("holds only play_sfx commands with integer indexes from 0 to sfxPerBankMax - 1", () => {
    for (const cmd of commands()) {
      expect(cmd.type).toBe("play_sfx");
      if (cmd.type === "play_sfx") {
        expect(isIntIn(cmd.sfx, 0, LIMITS.sfxPerBankMax - 1)).toBe(true);
      }
    }
  });
  it("varies the index, and reaches the first and the last index", () => {
    const indexes = new Set(commands().flatMap((c) => (c.type === "play_sfx" ? [c.sfx] : [])));
    expect(indexes.size).toBeGreaterThan(8);
    expect(indexes.has(0)).toBe(true);
    expect(indexes.has(LIMITS.sfxPerBankMax - 1)).toBe(true);
  });
  it("produces empty logs, logs with commands, empty frames, and frames with commands", () => {
    expect(logs().some((l) => l.length === 0)).toBe(true);
    expect(logs().some((l) => l.some((f) => f.length > 0))).toBe(true);
    const frames = logs().flat();
    expect(frames.some((f) => f.length === 0)).toBe(true);
    expect(frames.some((f) => f.length > 0)).toBe(true);
  });
  it("keeps most frames quiet, so an effect usually plays to its end", () => {
    const frames = logs().flat();
    const quiet = frames.filter((f) => f.length === 0).length;
    expect(quiet / frames.length).toBeGreaterThanOrEqual(0.5);
  });
});
