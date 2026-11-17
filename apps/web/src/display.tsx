// The 160 × 144 screen. Runs the host loop on requestAnimationFrame and paints the framebuffer
// through the skin's 4-shade palette.
import { DEFAULT_PALETTE_ID, PALETTES, toRgba } from "@retrogenie/console";
import { useEffect, useRef } from "react";
import type { AudioSynth } from "./audio-synth";
import type { GameHost } from "./game-host";
import type { InputSource } from "./input-source";

const WIDTH = 160;
const HEIGHT = 144;

interface DisplayProps {
  host: GameHost;
  input: InputSource;
  synth: AudioSynth;
  paletteId: string;
}

export function Display({ host, input, synth, paletteId }: DisplayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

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

    const tick = (now: number) => {
      host.advance(now - last, input.sample, synth.play);
      last = now;
      toRgba(host.render(), palette, image.data);
      ctx.putImageData(image, 0, 0);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [host, input, synth, paletteId]);

  return (
    <div className="screen-frame">
      <canvas ref={canvasRef} className="screen" width={WIDTH} height={HEIGHT} />
      <div className="lcd-grid" aria-hidden="true" />
    </div>
  );
}
