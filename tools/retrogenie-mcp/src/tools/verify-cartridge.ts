import { z } from "zod";
import { toolError, toolJson } from "../recipe-input";
import type { ToolDef } from "../registry";
import { verifyCartridge } from "../verify/core";

const MIN_TIMEOUT_MS = 1_000;
const MAX_TIMEOUT_MS = 120_000;

const VerifyCartridgeInput = z.object({
  slug: z.string(),
  timeoutMs: z.number().int().min(MIN_TIMEOUT_MS).max(MAX_TIMEOUT_MS).optional(),
});

export const verifyCartridgeTool: ToolDef<typeof VerifyCartridgeInput> = {
  name: "verify_cartridge",
  description:
    "Runs static checks (typecheck, lint) and isolated child execution checks (load, contract, frozen_step, random_logs) on a code cartridge.",
  input: VerifyCartridgeInput,
  async run(args, ctx) {
    if (
      args.timeoutMs !== undefined &&
      (!Number.isInteger(args.timeoutMs) ||
        args.timeoutMs < MIN_TIMEOUT_MS ||
        args.timeoutMs > MAX_TIMEOUT_MS)
    ) {
      return toolError(
        `Invalid timeoutMs ${args.timeoutMs}: expected an integer between ${MIN_TIMEOUT_MS} and ${MAX_TIMEOUT_MS}.`,
      );
    }

    try {
      const result = await verifyCartridge(args.slug, {
        cwd: ctx.repoRoot,
        ...(args.timeoutMs !== undefined ? { timeoutMs: args.timeoutMs } : {}),
      });
      return toolJson(result);
    } catch (err) {
      return toolError(err instanceof Error ? err.message : String(err));
    }
  },
};
