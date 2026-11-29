// Frame loop for one code cartridge. It touches no DOM: the browser scheduler and the canvas
// drawing are passed in, so tests run the loop with a fake scheduler and a fake host.
import type { AudioEvent, Framebuffer } from "@retrogenie/console";

export interface CartLoopHost {
  readonly framebuffer: Framebuffer;
  advance(
    elapsedMs: number,
    sampleInput: () => number,
    onAudio?: (events: readonly AudioEvent[]) => void,
  ): number;
  render(): Framebuffer;
}

export interface CartLoopOptions {
  readonly slug: string;
  readonly host: CartLoopHost;
  readonly sampleInput: () => number;
  readonly onAudio?: (events: readonly AudioEvent[]) => void;
  readonly schedule: (callback: (now: number) => void) => number;
  readonly cancel: (id: number) => void;
  readonly draw: (framebuffer: Framebuffer) => void;
  readonly onError?: (text: string) => void;
}

export interface CartLoop {
  start(): void;
  stop(): void;
  running(): boolean;
  // Set once a step or render throws. The loop never restarts after that.
  error(): string | null;
}

export function createCartLoop(opts: CartLoopOptions): CartLoop {
  let running = false;
  let pendingId: number | null = null;
  // The first tick has no earlier timestamp, so it adds no elapsed time.
  let lastNow: number | null = null;
  let failure: string | null = null;

  const fail = (phase: "step" | "render", err: unknown): void => {
    running = false;
    pendingId = null;
    const message = err instanceof Error ? err.message : String(err);
    failure = `Cartridge "${opts.slug}" stopped: the ${phase} threw: ${message}`;
    opts.onError?.(failure);
  };

  const tick = (now: number): void => {
    pendingId = null;
    if (!running) return;
    const elapsed = lastNow === null ? 0 : now - lastNow;
    lastNow = now;
    try {
      opts.host.advance(elapsed, opts.sampleInput, opts.onAudio);
    } catch (err) {
      fail("step", err);
      return;
    }
    try {
      // Draw only after render returns, so a throwing render leaves the last good frame on screen.
      opts.draw(opts.host.render());
    } catch (err) {
      fail("render", err);
      return;
    }
    pendingId = opts.schedule(tick);
  };

  return {
    start() {
      if (running || failure !== null) return;
      running = true;
      lastNow = null;
      pendingId = opts.schedule(tick);
    },
    stop() {
      running = false;
      if (pendingId !== null) {
        opts.cancel(pendingId);
        pendingId = null;
      }
    },
    running: () => running,
    error: () => failure,
  };
}
