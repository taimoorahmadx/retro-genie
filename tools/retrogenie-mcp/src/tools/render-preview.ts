import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DEFAULT_PALETTE_ID, LIMITS, PALETTES, toRgba } from "@retrogenie/console";
import { MAX_SCRIPT_FRAMES, parseScript, scriptToLog } from "@retrogenie/devkit";
import { z } from "zod";
import { framebufferToAscii } from "../ascii";
import { cartridgePath } from "../paths";
import { encodePng } from "../png";
import { toolError } from "../recipe-input";
import type { ToolContext, ToolDef, ToolResult } from "../registry";
import { scaleRgba } from "../scale";

const DEFAULT_TIMEOUT_MS = 20_000;
const TOOL_ROOT = fileURLToPath(new URL("../..", import.meta.url));
const PREVIEW_CHILD = fileURLToPath(new URL("../verify/preview-child.ts", import.meta.url));

const RenderPreviewInput = z.object({
  slug: z.string(),
  frame: z.number().int().min(0).max(MAX_SCRIPT_FRAMES),
  script: z.string().optional(),
  seed: z.number().int().min(0).max(0xffffffff).optional(),
  scale: z.number().int().min(1).max(8).optional(),
  ascii: z.enum(["half", "full"]).optional(),
});

export interface RenderPreviewOptions {
  readonly timeoutMs?: number;
}

type ChildReply =
  | {
      readonly type: "result";
      readonly ok: true;
      readonly framebuffer: string;
      readonly paletteId: string;
    }
  | { readonly type: "result"; readonly ok: false; readonly error: string };

function isChildReply(value: unknown): value is ChildReply {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "result" &&
    typeof (value as { ok?: unknown }).ok === "boolean"
  );
}

function runPreviewChildProcess(
  slugDir: string,
  frame: number,
  seed: number,
  log: Uint8Array,
  timeoutMs: number,
): Promise<
  | { readonly ok: true; readonly framebuffer: Uint8Array; readonly paletteId: string }
  | { readonly ok: false; readonly error: string }
> {
  return new Promise((resolve) => {
    let reply: ChildReply | null = null;
    let timedOut = false;
    let settled = false;

    const child: ChildProcess = spawn(process.execPath, ["--import", "tsx", PREVIEW_CHILD], {
      cwd: TOOL_ROOT,
      stdio: ["ignore", "pipe", "pipe", "ipc"],
    });

    child.on("message", (message: unknown) => {
      if (isChildReply(message)) {
        reply = message;
      }
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);

    const settle = (exitCode: number | null, signal: NodeJS.Signals | null, spawnErr?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      if (reply !== null) {
        if (reply.ok) {
          resolve({
            ok: true,
            framebuffer: new Uint8Array(Buffer.from(reply.framebuffer, "base64")),
            paletteId: reply.paletteId,
          });
        } else {
          resolve({ ok: false, error: reply.error });
        }
        return;
      }

      if (timedOut) {
        resolve({
          ok: false,
          error: `Cartridge preview timed out after ${timeoutMs} ms.`,
        });
        return;
      }
      if (spawnErr !== undefined) {
        resolve({ ok: false, error: `Failed to start preview child: ${spawnErr}` });
        return;
      }
      resolve({
        ok: false,
        error:
          signal !== null
            ? `Preview process killed by signal ${signal}.`
            : `Preview process exited with code ${exitCode} before returning a frame.`,
      });
    };

    child.on("error", (err: Error) => settle(null, null, err.message));
    child.on("close", (code, signal) => settle(code, signal));

    try {
      child.send({
        slugDir,
        frame,
        seed,
        log: Array.from(log),
      });
    } catch {
      // Child already closed; close event will settle.
    }
  });
}

/**
 * Renders a frame of a code cartridge in an isolated child process and returns a PNG image block
 * plus an ASCII text block.
 */
export async function renderPreview(
  rawArgs: {
    readonly slug: string;
    readonly frame: number;
    readonly script?: string | undefined;
    readonly seed?: number | undefined;
    readonly scale?: number | undefined;
    readonly ascii?: "half" | "full" | undefined;
  },
  ctx: ToolContext,
  options?: RenderPreviewOptions,
): Promise<ToolResult> {
  const frame = rawArgs.frame;
  if (!Number.isInteger(frame) || frame < 0 || frame > MAX_SCRIPT_FRAMES) {
    return toolError(
      `Invalid frame ${frame}: expected an integer between 0 and ${MAX_SCRIPT_FRAMES}.`,
    );
  }

  const seed = rawArgs.seed ?? 1;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    return toolError(`Invalid seed ${seed}: expected an unsigned 32-bit integer.`);
  }

  const scale = rawArgs.scale ?? 3;
  if (!Number.isInteger(scale) || scale < 1 || scale > 8) {
    return toolError(`Invalid scale ${scale}: expected an integer between 1 and 8.`);
  }

  const asciiMode = rawArgs.ascii ?? "half";
  if (asciiMode !== "half" && asciiMode !== "full") {
    return toolError(`Invalid ascii mode "${String(asciiMode)}": expected "half" or "full".`);
  }

  let slugDir: string;
  try {
    slugDir = cartridgePath(rawArgs.slug, ctx.repoRoot);
  } catch (err) {
    return toolError(err instanceof Error ? err.message : String(err));
  }
  if (!existsSync(slugDir)) {
    return toolError(`Cartridge "${rawArgs.slug}" does not exist at cartridges/${rawArgs.slug}.`);
  }

  const log = new Uint8Array(frame);
  if (rawArgs.script !== undefined) {
    const parsed = parseScript(rawArgs.script);
    if (!parsed.ok) {
      return toolError(
        `Script error at line ${parsed.error.line}, col ${parsed.error.col}: ${parsed.error.reason}`,
      );
    }
    const scriptLog = scriptToLog(parsed.value);
    log.set(scriptLog.subarray(0, frame));
  }

  const timeoutMs = options?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const childResult = await runPreviewChildProcess(slugDir, frame, seed, log, timeoutMs);
  if (!childResult.ok) {
    return toolError(childResult.error);
  }

  const palette =
    PALETTES.find((p) => p.id === childResult.paletteId) ??
    PALETTES.find((p) => p.id === DEFAULT_PALETTE_ID) ??
    PALETTES[0];
  if (!palette) {
    return toolError("No console palettes available.");
  }

  const rgba = toRgba(childResult.framebuffer, palette.colors);
  const scaled =
    scale === 1 ? rgba : scaleRgba(rgba, LIMITS.screenWidth, LIMITS.screenHeight, scale);
  const png = encodePng(LIMITS.screenWidth * scale, LIMITS.screenHeight * scale, scaled);

  return {
    content: [
      {
        type: "image",
        data: Buffer.from(png).toString("base64"),
        mimeType: "image/png",
      },
      {
        type: "text",
        text: framebufferToAscii(childResult.framebuffer, asciiMode),
      },
    ],
  };
}

export const renderPreviewTool: ToolDef<typeof RenderPreviewInput> = {
  name: "render_preview",
  description:
    "Runs a code cartridge headlessly in an isolated child process to the given frame and returns a PNG image and ASCII preview.",
  input: RenderPreviewInput,
  run: (args, ctx) => renderPreview(args, ctx),
};
