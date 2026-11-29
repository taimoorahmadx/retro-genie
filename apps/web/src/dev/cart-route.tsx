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
import { createCartLoop } from "./cart-loop";
import { parseCartParams } from "./cart-params";

const WIDTH = 160;
const HEIGHT = 144;
// Integer scale keeps the pixels sharp on a desktop browser.
const SCALE = 3;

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
      style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}
    >
      <div style={{ position: "relative" }}>
        <canvas
          ref={canvasRef}
          width={WIDTH}
          height={HEIGHT}
          style={{
            width: WIDTH * SCALE,
            height: HEIGHT * SCALE,
            imageRendering: "pixelated",
            display: "block",
          }}
        />
        {paused && errorText === null && (
          <div
            role="status"
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              background: "rgba(0, 0, 0, 0.6)",
              color: "#fff",
            }}
          >
            <p style={{ margin: 0, fontWeight: "bold" }}>Paused</p>
            <button type="button" onClick={togglePause}>
              Resume
            </button>
            <button type="button" onClick={restart}>
              Restart
            </button>
          </div>
        )}
      </div>
      {errorText !== null && (
        <>
          <CartErrorScreen text={errorText} />
          <button type="button" onClick={restart}>
            Restart
          </button>
        </>
      )}
      <Controls input={input} onStart={togglePause} />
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
