// Dev-only route: runs one code cartridge on the generic Sim host. It reuses the phone's
// Controls, input source, and audio synth, but not Display (which reads Arcade-only fields).
// Only the Vite dev server reaches this file. main.tsx loads it with a dynamic import behind
// import.meta.env.DEV, so a production build never includes it.

import { cartridgeLoaders, cartridgeSlugs } from "virtual:retrogenie-cartridges";
import type { Framebuffer } from "@retrogenie/console";
import { buttonForKeyCode, DEFAULT_PALETTE_ID, PALETTES, toRgba } from "@retrogenie/console";
import { type CodeCartridge, isCodeCartridge } from "@retrogenie/devkit";
import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { type AudioSynth, createAudioSynth } from "../audio-synth";
import { Controls } from "../controls";
import { createInputSource, type InputSource } from "../input-source";
import { createSimHost } from "../sim-host";
import { CartErrorScreen, type CartProblem, describeCartProblem } from "./cart-error-screen";
import { CONSOLE_HEIGHT, CONSOLE_WIDTH, fitScale } from "./cart-fit";
import { createCartLoop } from "./cart-loop";
import { parseCartParams } from "./cart-params";

const WIDTH = 160;
const HEIGHT = 144;
// The same skins and storage key as the phone app, so a developer sees the console they ship to.
// Each dot shows the skin's body colour and its A/B button colour, copied from styles.css.
const SKINS = [
  { id: "navy", body: "#2b3a55", button: "#c8473f" },
  { id: "dmg", body: "#a7acb6", button: "#a82046" },
  { id: "stealth", body: "#2d313b", button: "#0fbf8a" },
  { id: "purple", body: "#3a2b52", button: "#5a437f" },
] as const;
// Room for the skin column on the left, mirrored on the right so the console stays centred.
const SIDE_WIDTH = 36;
const SKIN_KEY = "retrogenie_skin";
function readSkin(): string {
  try {
    const saved = window.localStorage.getItem(SKIN_KEY);
    return SKINS.find((skin) => skin.id === saved)?.id ?? "navy";
  } catch {
    return "navy";
  }
}
const iconButton = {
  display: "grid",
  placeItems: "center",
  width: 30,
  height: 30,
  padding: 0,
  border: 0,
  borderRadius: 4,
  background: "transparent",
  color: "inherit",
  cursor: "pointer",
} as const;
const keycap = {
  padding: "1px 6px",
  border: "1px solid rgba(255,255,255,0.4)",
  borderBottomWidth: 2,
  borderRadius: 4,
  background: "rgba(255,255,255,0.08)",
  font: "inherit",
  fontSize: 12,
} as const;
const svgProps = {
  width: 20,
  height: 20,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;
function PauseIcon() {
  return (
    <svg {...svgProps}>
      <title>Pause</title>
      <path d="M9 5v14M15 5v14" />
    </svg>
  );
}
function PlayIcon() {
  return (
    <svg {...svgProps}>
      <title>Play</title>
      <path d="M8 5l11 7-11 7z" fill="currentColor" />
    </svg>
  );
}
function SoundOnIcon() {
  return (
    <svg {...svgProps}>
      <title>Sound on</title>
      <path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11" />
    </svg>
  );
}
function SoundOffIcon() {
  return (
    <svg {...svgProps}>
      <title>Sound off</title>
      <path d="M4 9v6h4l5 4V5L8 9zM17 9.5l4 5M21 9.5l-4 5" />
    </svg>
  );
}
function RestartIcon() {
  return (
    <svg {...svgProps}>
      <title>Restart</title>
      <path d="M4 12a8 8 0 1 0 3-6.2M4 4v5h5" />
    </svg>
  );
}
function Keys({ caps, label }: { caps: readonly string[]; label: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      {caps.map((cap) => (
        <kbd key={cap} style={keycap}>
          {cap}
        </kbd>
      ))}
      <span style={{ opacity: 0.75 }}>{label}</span>
    </span>
  );
}

interface Session {
  pause(): void;
  resume(): void;
  dispose(): void;
}

interface MountRecord {
  readonly root: HTMLElement;
  readonly slug: string;
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function CartRoute({ slug, seed }: { slug: string; seed: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [input] = useState<InputSource>(createInputSource);
  const [synth] = useState<AudioSynth>(createAudioSynth);
  const [attempt, setAttempt] = useState(0);
  const [paused, setPaused] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [skin, setSkin] = useState(readSkin);
  const [muted, setMuted] = useState(false);
  const [scale, setScale] = useState(() =>
    fitScale(window.innerWidth - 2 * (SIDE_WIDTH + 8), window.innerHeight),
  );
  const sessionRef = useRef<Session | null>(null);
  // Mirrors `paused` for code that runs after an await, when the React state is stale.
  const pausedRef = useRef(false);

  useEffect(() => {
    let disposed = false;
    setErrorText(null);
    const known = cartridgeSlugs;
    const fail = (problem: CartProblem) => {
      if (!disposed) setErrorText(describeCartProblem(problem, slug, known));
    };

    const attach = async () => {
      const loader = Object.hasOwn(cartridgeLoaders, slug) ? cartridgeLoaders[slug] : undefined;
      if (!loader) {
        fail({ kind: "unknown_slug" });
        return;
      }
      let exported: unknown;
      try {
        exported = (await loader()).cartridge;
      } catch (err) {
        fail({ kind: "import_error", message: errorMessage(err) });
        return;
      }
      if (disposed) return;
      if (!isCodeCartridge(exported)) {
        const badInitial =
          typeof exported === "object" &&
          exported !== null &&
          "initial" in exported &&
          typeof exported.initial !== "function";
        fail(badInitial ? { kind: "bad_initial" } : { kind: "missing_cartridge" });
        return;
      }
      const cartridge: CodeCartridge<unknown> = exported;
      let initialState: unknown;
      try {
        initialState = cartridge.initial(seed);
      } catch (err) {
        fail({ kind: "import_error", message: `initial(seed) threw: ${errorMessage(err)}` });
        return;
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) {
        fail({ kind: "import_error", message: "this browser has no 2D canvas" });
        return;
      }

      const host = createSimHost(cartridge.simulation, initialState);
      const palette = (
        PALETTES.find((p) => p.id === cartridge.paletteId) ??
        PALETTES.find((p) => p.id === DEFAULT_PALETTE_ID) ??
        PALETTES[0]
      ).colors;
      const image = ctx.createImageData(WIDTH, HEIGHT);
      const loop = createCartLoop({
        slug,
        host,
        sampleInput: input.sample,
        onAudio: synth.play,
        schedule: (callback) => requestAnimationFrame(callback),
        cancel: (id) => cancelAnimationFrame(id),
        draw: (framebuffer: Framebuffer) => {
          toRgba(framebuffer, palette, image.data);
          ctx.putImageData(image, 0, 0);
        },
        onError: (text) => {
          if (!disposed) setErrorText(text);
        },
      });

      sessionRef.current = {
        pause: () => loop.stop(),
        resume: () => loop.start(),
        dispose: () => {
          loop.stop();
          synth.silence();
        },
      };
      if (!pausedRef.current) loop.start();
    };

    void attach();
    return () => {
      disposed = true;
      sessionRef.current?.dispose();
      sessionRef.current = null;
    };
  }, [slug, seed, attempt, input, synth]);

  const togglePause = useCallback(() => {
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    if (next) sessionRef.current?.pause();
    else sessionRef.current?.resume();
  }, []);

  useEffect(() => {
    const onResize = () =>
      setScale(fitScale(window.innerWidth - 2 * (SIDE_WIDTH + 8), window.innerHeight));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", skin);
    try {
      window.localStorage.setItem(SKIN_KEY, skin);
    } catch {
      // The skin still applies for this visit.
    }
  }, [skin]);
  const toggleMute = () => {
    synth.setMuted(!muted);
    setMuted(!muted);
  };
  const restart = () => {
    pausedRef.current = false;
    setPaused(false);
    setAttempt((n) => n + 1);
  };

  // Keyboard keys match the phone app: Start pauses, and the other keys feed the input latch.
  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      const button = buttonForKeyCode(e.code);
      if (!button) return;
      e.preventDefault();
      if (button === "start") {
        if (e.type === "keydown" && !e.repeat) togglePause();
        return;
      }
      if (e.type === "keydown") input.press(`key:${e.code}`, button);
      else input.release(`key:${e.code}`);
    };
    const letGo = () => input.releaseAll();
    window.addEventListener("keydown", keyboard);
    window.addEventListener("keyup", keyboard);
    window.addEventListener("blur", letGo);
    return () => {
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("keyup", keyboard);
      window.removeEventListener("blur", letGo);
    };
  }, [input, togglePause]);

  return (
    <div
      onPointerDown={() => void synth.unlock()}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        height: "100%",
        gap: 8,
        padding: "8px 0",
      }}
    >
      <div
        className="dev-toolbar"
        style={{
          display: "flex",
          justifyContent: "center",
          alignItems: "center",
          width: CONSOLE_WIDTH * scale,
          fontSize: 13,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            style={iconButton}
            aria-label={muted ? "Sound off" : "Sound on"}
            title={muted ? "Sound off" : "Sound on"}
            aria-pressed={muted}
            onClick={toggleMute}
          >
            {muted ? <SoundOffIcon /> : <SoundOnIcon />}
          </button>
          <button
            type="button"
            style={iconButton}
            aria-label={paused ? "Resume" : "Pause"}
            title={paused ? "Resume" : "Pause"}
            onClick={togglePause}
          >
            {paused ? <PlayIcon /> : <PauseIcon />}
          </button>
          <button
            type="button"
            style={iconButton}
            aria-label="Restart"
            title="Restart"
            onClick={restart}
          >
            <RestartIcon />
          </button>
        </div>
      </div>
      <style>
        {
          ".cart-fit .screen-frame { width: calc(100% - 12px); } .cart-fit .controls { flex: 1; justify-content: center; padding-bottom: 28px; } .cart-fit .pad-row { padding: 0 12px; } .cart-fit .dpad { width: 150px; } .cart-fit .ab-well { padding: 0; gap: 12px; background: none; box-shadow: none; transform: none; align-items: flex-start; } .cart-fit .ab-well .action { width: 60px; height: 60px; } .cart-fit .ab-well .action:first-child { margin-top: 38px; } .cart-fit .meta-row { gap: 22px; padding-top: 16px; } .cart-fit .pill { width: 80px; height: 24px; }"
        }
      </style>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <div
          className="skin-column"
          style={{
            width: SIDE_WIDTH,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 14,
            paddingTop: 14,
          }}
        >
          {SKINS.map(({ id, body, button }) => (
            <button
              key={id}
              type="button"
              title={`Skin: ${id}`}
              aria-label={`Skin: ${id}`}
              aria-pressed={skin === id}
              onClick={() => setSkin(id)}
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                background: `linear-gradient(135deg, ${body} 55%, ${button} 55%)`,
                border: skin === id ? "2px solid #fff" : "2px solid #4a4f5c",
                cursor: "pointer",
              }}
            />
          ))}
        </div>
        <div
          className="cart-fit"
          style={{ width: CONSOLE_WIDTH * scale, height: CONSOLE_HEIGHT * scale }}
        >
          <main
            className="handheld"
            style={{
              width: CONSOLE_WIDTH,
              height: CONSOLE_HEIGHT,
              transform: `scale(${scale})`,
              transformOrigin: "top left",
            }}
          >
            <section className="lens">
              <div className="screen-frame">
                <canvas ref={canvasRef} className="screen" width={WIDTH} height={HEIGHT} />
                <div className="lcd-grid" aria-hidden="true" />
                {paused && errorText === null && (
                  <div className="banner" role="status">
                    <p className="banner-title">Paused</p>
                    <button type="button" className="banner-button" onClick={togglePause}>
                      Resume
                    </button>
                    <button
                      type="button"
                      className="banner-button banner-button-alt"
                      onClick={restart}
                    >
                      Restart
                    </button>
                  </div>
                )}
              </div>
              <p className="cart-title">{slug}</p>
            </section>
            {errorText !== null && <CartErrorScreen text={errorText} />}
            <Controls input={input} onStart={togglePause} />
          </main>
        </div>
        <div style={{ width: SIDE_WIDTH }} />
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "6px 14px",
          padding: "0 8px",
          fontSize: 12,
        }}
      >
        <Keys caps={["←", "↑", "↓", "→", "WASD"]} label="Move" />
        <Keys caps={["X", "K"]} label="A" />
        <Keys caps={["Z", "J"]} label="B" />
        <Keys caps={["Enter"]} label="Start" />
        <Keys caps={["Shift"]} label="Select" />
      </div>
    </div>
  );
}
let mounted: { readonly record: MountRecord; readonly reactRoot: Root } | null = null;

function unmountCartRoute(): void {
  if (!mounted) return;
  const { reactRoot } = mounted;
  mounted = null;
  reactRoot.unmount();
}

export function mountCartRoute(root: HTMLElement, slug: string): void {
  unmountCartRoute();
  const parsed = parseCartParams(window.location.search);
  const seed = parsed?.ok ? parsed.seed : 1;
  const reactRoot = createRoot(root);
  reactRoot.render(<CartRoute slug={slug} seed={seed} />);
  mounted = { record: { root, slug }, reactRoot };
}

// Hot reload: the module accepts its own updates. On dispose it keeps the mount in `data`, so the
// re-evaluated module remounts the same cartridge at once from its initial state.
const hot = import.meta.hot;
if (hot) {
  hot.accept();
  hot.dispose((data: { mount?: MountRecord }) => {
    if (mounted) data.mount = mounted.record;
    unmountCartRoute();
  });
}
const previous = hot?.data.mount as MountRecord | undefined;
if (previous) mountCartRoute(previous.root, previous.slug);
