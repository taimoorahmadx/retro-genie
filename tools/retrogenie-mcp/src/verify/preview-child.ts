// Child entry point for render_preview: loads a cartridge, steps to the requested frame,
// renders the framebuffer, and returns the raw framebuffer bytes plus paletteId over IPC.
// Spec: dev-kit, task 4.13; design "render_preview".
import { loadCartridge } from "./load";

interface PreviewStartMessage {
  readonly slugDir: string;
  readonly frame: number;
  readonly seed: number;
  readonly log: readonly number[];
}

function isPreviewStartMessage(value: unknown): value is PreviewStartMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { slugDir?: unknown }).slugDir === "string" &&
    typeof (value as { frame?: unknown }).frame === "number"
  );
}

function sendAndExit(message: unknown, exitCode: number): void {
  if (process.send === undefined) {
    process.exit(exitCode);
  }
  process.send(message, () => process.exit(exitCode));
}

async function runPreviewChild(msg: PreviewStartMessage): Promise<void> {
  const loaded = await loadCartridge(msg.slugDir);
  if (!loaded.ok) {
    sendAndExit(
      { type: "result", ok: false, error: `Failed to load cartridge: ${loaded.detail}` },
      0,
    );
    return;
  }

  const cart = loaded.cartridge;
  let state: unknown;
  try {
    state = cart.initial(msg.seed);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    sendAndExit({ type: "result", ok: false, error: `Cartridge initial() threw: ${detail}` }, 0);
    return;
  }

  for (let i = 0; i < msg.frame; i += 1) {
    try {
      const stepped = cart.simulation.step(state, msg.log[i] ?? 0);
      state = stepped.state;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      sendAndExit(
        { type: "result", ok: false, error: `Cartridge step() threw at frame ${i}: ${detail}` },
        0,
      );
      return;
    }
  }

  try {
    const fb = cart.simulation.render(state);
    sendAndExit(
      {
        type: "result",
        ok: true,
        framebuffer: Buffer.from(fb).toString("base64"),
        paletteId: cart.paletteId,
      },
      0,
    );
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    sendAndExit(
      {
        type: "result",
        ok: false,
        error: `Cartridge render() threw at frame ${msg.frame}: ${detail}`,
      },
      0,
    );
  }
}

process.once("message", (raw: unknown) => {
  if (!isPreviewStartMessage(raw)) {
    process.exit(2);
  }
  runPreviewChild(raw).catch((err) => {
    const detail = err instanceof Error ? err.message : String(err);
    sendAndExit({ type: "result", ok: false, error: detail }, 1);
  });
});
