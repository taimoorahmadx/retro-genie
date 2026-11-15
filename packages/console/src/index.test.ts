// Task 12.1: pins the public entry point. The package is consumed through `.` and `./testing`
// only, so a missing, extra, or renamed export here breaks other packages without a local failure.
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as channelState from "./audio/channel-state";
import * as presets from "./audio/presets";
import * as sequencer from "./audio/sequencer";
import * as audioTypes from "./audio/types";
import * as font from "./font";
import * as fontData from "./font-data";
import * as framebuffer from "./framebuffer";
import * as fx from "./fx";
import * as fxTrig from "./fx-trig";
import * as hash from "./hash";
import type {
  AudioCommand,
  AudioEvent,
  AudioState,
  BackgroundMap,
  ButtonName,
  Channel,
  ChannelState,
  Checkpoint,
  ContractViolation,
  ContractViolationCode,
  Duty,
  Framebuffer,
  InputLatch,
  Instrument,
  LatchSource,
  MusicPattern,
  MusicTrack,
  Palette,
  PaletteDef,
  Result,
  Rgb,
  RunOptions,
  RunResult,
  Scene,
  SceneIssue,
  SceneIssueCode,
  Sfx,
  SfxPlay,
  SfxSlot,
  SfxStep,
  Shade,
  Simulation,
  SoundBank,
  Sprite,
  StepResult,
  Voice,
  VoiceTimer,
} from "./index";
import * as api from "./index";
import * as input from "./input";
import * as inputLatch from "./input-latch";
import * as limits from "./limits";
import * as palette from "./palette";
import * as render from "./render";
import * as result from "./result";
import * as rng from "./rng";
import * as scene from "./scene";
import * as sim from "./sim";
import * as tile from "./tile";

// Compile-time check: every public type is exported from the entry point. `tsc` fails if one
// is missing. Nothing reads this at runtime.
export type PublicTypes = [
  AudioCommand,
  AudioEvent,
  AudioState,
  BackgroundMap,
  ButtonName,
  Channel,
  ChannelState,
  Checkpoint,
  ContractViolation,
  ContractViolationCode,
  Duty,
  Framebuffer,
  InputLatch,
  Instrument,
  LatchSource,
  MusicPattern,
  MusicTrack,
  Palette,
  PaletteDef,
  Result<number, string>,
  Rgb,
  RunOptions,
  RunResult<number>,
  Scene,
  SceneIssue,
  SceneIssueCode,
  Sfx,
  SfxPlay,
  SfxSlot,
  SfxStep,
  Shade,
  Simulation<number>,
  SoundBank,
  Sprite,
  StepResult<number>,
  Voice,
  VoiceTimer,
];

// The value exports, grouped by module, as read from the source files. Types are checked above.
const EXPECTED_VALUES: Record<string, readonly string[]> = {
  limits: ["LIMITS"],
  framebuffer: ["createFramebuffer", "toRgba"],
  palette: ["PALETTES", "DEFAULT_PALETTE_ID"],
  tile: ["packTile", "unpackTile", "tilePixel", "flipPixelsX", "flipPixelsY"],
  font: ["GLYPHS", "FALLBACK_GLYPH", "FONT_BANK", "textToGlyphs", "isRenderableText"],
  "font-data": ["GLYPH_ROWS"],
  scene: [
    "HUD_EMPTY",
    "HUD_TILE_BASE",
    "HUD_GLYPH_BASE",
    "hudTile",
    "hudGlyph",
    "withHudText",
    "metaSprite",
    "checkScene",
  ],
  render: ["renderScene"],
  input: [
    "BUTTON",
    "BUTTON_ORDER",
    "toMask",
    "isDown",
    "pressedEdges",
    "releasedEdges",
    "HOST_RESERVED_BUTTONS",
    "toSimMask",
    "KEY_MAP",
    "buttonForKeyCode",
  ],
  "input-latch": ["emptyLatch", "latchDown", "latchUp", "latchReleaseAll", "latchSample"],
  fx: ["FX_ONE", "FX_MAX", "FX_MIN", "fxFromInt", "fxFloor", "fxAdd", "fxSub", "fxMul", "fxDiv"],
  "fx-trig": ["SIN_TABLE", "fxSin", "fxCos"],
  rng: ["rngNext", "rngInt"],
  hash: ["hashBytes", "hashWords"],
  "audio/types": ["CHANNEL", "CELL_HOLD", "CELL_REST"],
  "audio/channel-state": ["initialChannelStates", "applyAudioEvents"],
  "audio/sequencer": ["initialAudioState", "audioStep"],
  "audio/presets": ["SFX_PRESETS"],
  sim: ["runFrames", "checkSimulationContract"],
};

const MODULES: Record<string, Record<string, unknown>> = {
  limits,
  result,
  framebuffer,
  palette,
  tile,
  font,
  "font-data": fontData,
  scene,
  render,
  input,
  "input-latch": inputLatch,
  fx,
  "fx-trig": fxTrig,
  rng,
  hash,
  "audio/types": audioTypes,
  "audio/channel-state": channelState,
  "audio/sequencer": sequencer,
  "audio/presets": presets,
  sim,
};

const indexSource = readFileSync(new URL("./index.ts", import.meta.url), "utf8");

describe("public entry point (task 12.1)", () => {
  it("exports exactly the value exports of the listed modules", () => {
    const expected = Object.values(EXPECTED_VALUES).flat().sort();
    expect(Object.keys(api).sort()).toEqual(expected);
  });

  it("lists no name twice across modules", () => {
    const all = Object.values(EXPECTED_VALUES).flat();
    expect(new Set(all).size).toBe(all.length);
  });

  for (const [name, keys] of Object.entries(EXPECTED_VALUES)) {
    it(`re-exports every value of ${name} as the same binding`, () => {
      const mod = MODULES[name];
      expect(mod).toBeDefined();
      expect(Object.keys(mod ?? {}).sort()).toEqual([...keys].sort());
      for (const key of keys) {
        expect((api as Record<string, unknown>)[key]).toBe(mod?.[key]);
      }
    });
  }

  it("has no runtime value in result.ts, which only declares a type", () => {
    expect(Object.keys(result)).toEqual([]);
  });

  it("exposes no read accessor for AudioState", () => {
    const names = Object.keys(api);
    const accessors = names.filter((n) => /^(get|read|peek|select)/i.test(n) && /audio/i.test(n));
    expect(accessors).toEqual([]);
  });

  it("does not export the testing entry, scripts, or deferred replay code", () => {
    const names = Object.keys(api);
    const banned = [
      "encodeReplay",
      "decodeReplay",
      "verifyReplay",
      "arbU32",
      "arbButtonLog",
      "arbReplayFile",
      "arbReplayText",
    ];
    for (const name of banned) {
      expect(names).not.toContain(name);
    }
    expect(names.filter((n) => /^arb[A-Z]/.test(n))).toEqual([]);
  });

  it("index.ts is a list of named re-exports with no `export *`", () => {
    expect(indexSource).not.toMatch(/export\s*\*/);
    expect(indexSource).not.toMatch(/export\s+default/);
    expect(indexSource).toMatch(/export\s*(type\s*)?\{/);
  });

  it("index.ts does not reach into testing, scripts, replay, or base64url", () => {
    expect(indexSource).not.toMatch(/from\s+["'][^"']*(testing|scripts|replay|base64url)/);
  });

  it("index.ts no longer carries the placeholder note", () => {
    expect(indexSource).not.toMatch(/exports nothing/i);
    expect(indexSource).not.toMatch(/added in task 12\.1/i);
  });

  it("index.ts re-exports from each listed module", () => {
    const modules = [
      "limits",
      "result",
      "framebuffer",
      "palette",
      "tile",
      "font",
      "font-data",
      "scene",
      "render",
      "input",
      "input-latch",
      "fx",
      "fx-trig",
      "rng",
      "hash",
      "audio/types",
      "audio/channel-state",
      "audio/sequencer",
      "audio/presets",
      "sim",
    ];
    for (const m of modules) {
      expect(indexSource, `index.ts should re-export from ./${m}`).toMatch(
        new RegExp(`from\\s+["']\\./${m}(\\.js|\\.ts)?["']`),
      );
    }
  });
});

describe("property coverage (task 12.1)", () => {
  // The task's check: the vitest run lists every property from CR-P1 to CR-P21. CR-P22 and CR-P23
  // belong to the deferred replay codec (D-48), so they must not be required here.
  it("has a test named for each of CR-P1 to CR-P21 in the package sources", () => {
    const root = new URL("./", import.meta.url);
    const files = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.test\.ts$/.test(f))
      .sort();
    const found = new Set<number>();
    for (const f of files) {
      const text = readFileSync(new URL(f, root), "utf8");
      for (const m of text.matchAll(/\b(?:it|test)(?:\.\w+)?\(\s*["'`]CR-P(\d+)\b/g)) {
        found.add(Number(m[1]));
      }
    }
    const missing: number[] = [];
    for (let n = 1; n <= 21; n++) {
      if (!found.has(n)) {
        missing.push(n);
      }
    }
    expect(missing).toEqual([]);
  });
});

describe("package README (task 12.1)", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");

  it("no longer says the package is not started", () => {
    expect(readme).not.toMatch(/not started/i);
    expect(readme).not.toMatch(/no code until/i);
  });

  it("describes both entry points", () => {
    expect(readme).toContain("@retrogenie/console");
    expect(readme).toContain("@retrogenie/console/testing");
  });

  it("states the determinism and no-DOM rules", () => {
    expect(readme).toMatch(/determinis/i);
    expect(readme).toMatch(/DOM/);
  });

  it("names the owning spec", () => {
    expect(readme).toMatch(/console-runtime/);
  });
});
