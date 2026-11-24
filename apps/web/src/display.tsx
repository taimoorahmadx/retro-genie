// The 160 × 144 screen in its lens. Runs the host loop on requestAnimationFrame, paints the
// framebuffer through the skin's 4-shade palette, and shows the win, lose, and pause banners.

import type { CartridgeGenieMeta } from "@retrogenie/cartridge";
import { DEFAULT_PALETTE_ID, PALETTES, toRgba } from "@retrogenie/console";
import { useEffect, useRef, useState } from "react";
import type { AudioSynth } from "./audio-synth";
import type { GameHost } from "./game-host";
import { GenieBadge } from "./genie-badge";
import type { InputSource } from "./input-source";

const WIDTH = 160;
const HEIGHT = 144;

interface DisplayProps {
  host: GameHost;
  input: InputSource;
  synth: AudioSynth;
  paletteId: string;
  title: string;
  genie?: CartridgeGenieMeta | null;
  paused: boolean;
  onResume: () => void;
  onRestart: () => void;
}

export function Display({
  host,
  input,
  synth,
  paletteId,
  title,
  genie,
  paused,
  onResume,
  onRestart,
}: DisplayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  // 0 playing, 1 win, 2 lose. Changes at most twice per game, so React state is cheap here.
  const [outcome, setOutcome] = useState<0 | 1 | 2>(host.state().outcome);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    const palette = (
      PALETTES.find((p) => p.id === paletteId) ??
      PALETTES.find((p) => p.id === DEFAULT_PALETTE_ID) ??
      PALETTES[0]
    ).colors;
    const image = ctx.createImageData(WIDTH, HEIGHT);
    let last = performance.now();
    let frame = 0;
    let health = host.state().playerHealth;
    let shownOutcome = host.state().outcome;
    setOutcome(shownOutcome);
    if (paused || shownOutcome !== 0) synth.silence();

    const tick = (now: number) => {
      if (!paused && shownOutcome === 0) host.advance(now - last, input.sample, synth.play);
      last = now;
      const state = host.state();
      if (state.playerHealth < health) {
        // Removing and re-adding the class restarts the CSS animation.
        const el = frameRef.current;
        if (el) {
          el.classList.remove("shake");
          void el.offsetWidth;
          el.classList.add("shake");
        }
      }
      health = state.playerHealth;
      if (state.outcome !== shownOutcome) {
        shownOutcome = state.outcome;
        setOutcome(shownOutcome);
        if (shownOutcome !== 0) synth.silence();
      }
      toRgba(host.render(), palette, image.data);
      ctx.putImageData(image, 0, 0);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [host, input, synth, paletteId, paused]);

  return (
    <section className="lens">
      <div className="screen-frame" ref={frameRef}>
        <canvas ref={canvasRef} className="screen" width={WIDTH} height={HEIGHT} />
        <div className="lcd-grid" aria-hidden="true" />
        {outcome === 1 && (
          <div className="banner banner-win" role="status">
            <p className="banner-title">Victory!</p>
            <button type="button" className="banner-button" onClick={onRestart}>
              Play Again
            </button>
          </div>
        )}
        {outcome === 2 && (
          <div className="banner banner-lose" role="status">
            <p className="banner-title">Game over</p>
            <button type="button" className="banner-button" onClick={onRestart}>
              Try Again
            </button>
          </div>
        )}
        {outcome === 0 && paused && (
          <div className="banner" role="status">
            <p className="banner-title">Paused</p>
            <button type="button" className="banner-button" onClick={onResume}>
              Resume
            </button>
            <button type="button" className="banner-button banner-button-alt" onClick={onRestart}>
              Restart
            </button>
          </div>
        )}
      </div>
      <p className="cart-title">{title}</p>
      <GenieBadge genie={genie} />
    </section>
  );
}
