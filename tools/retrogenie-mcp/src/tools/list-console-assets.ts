import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { LIMITS, PALETTES } from "@retrogenie/console";
import { listAssets } from "@retrogenie/devkit";
import { z } from "zod";
import { toolError, toolJson } from "../recipe-input";
import type { ToolDef } from "../registry";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

const ListConsoleAssetsInput = z.object({
  kind: z.enum(["sprite", "tileset", "sfx", "music"]).optional(),
  tag: z.string().optional(),
  limit: z.number().int().min(1).max(MAX_LIMIT).optional(),
});

export interface ConsoleAssetSummary {
  readonly id: string;
  readonly kind: string;
  readonly size?: number;
  readonly tags: readonly string[];
}

function collectJsonFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectJsonFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".json")) {
      out.push(full);
    }
  }
  return out;
}

function extractSizes(parsed: unknown): Map<string, number> {
  const sizes = new Map<string, number>();
  const items: unknown[] = Array.isArray(parsed)
    ? parsed
    : typeof parsed === "object" &&
        parsed !== null &&
        "entries" in parsed &&
        Array.isArray((parsed as { entries: unknown }).entries)
      ? (parsed as { entries: unknown[] }).entries
      : [parsed];

  for (const item of items) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.id === "string" && typeof record.size === "number") {
      sizes.set(record.id, record.size);
    }
  }
  return sizes;
}

export const listConsoleAssetsTool: ToolDef<typeof ListConsoleAssetsInput> = {
  name: "list_console_assets",
  description:
    "Lists console limits, palette ids, and matching sprites, tilesets, and sounds from assets/library/.",
  input: ListConsoleAssetsInput,
  async run(args, ctx) {
    const limit = args.limit ?? DEFAULT_LIMIT;
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      return toolError(
        `Invalid limit ${String(args.limit)}: expected integer between 1 and ${MAX_LIMIT}.`,
      );
    }

    const libraryDir = path.join(ctx.repoRoot, "assets", "library");
    if (!existsSync(libraryDir)) {
      return toolError(`Asset library directory not found at ${libraryDir}.`);
    }

    const filter = {
      ...(args.kind !== undefined ? { kind: args.kind } : {}),
      ...(args.tag !== undefined ? { tag: args.tag } : {}),
    };

    const matched: ConsoleAssetSummary[] = [];
    for (const file of collectJsonFiles(libraryDir)) {
      const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
      const sizes = extractSizes(parsed);
      for (const summary of listAssets(parsed, filter)) {
        const size = sizes.get(summary.id);
        matched.push({
          id: summary.id,
          kind: summary.kind,
          ...(size !== undefined ? { size } : {}),
          tags: summary.tags,
        });
      }
    }

    return toolJson({
      limits: LIMITS,
      palettes: PALETTES.map((palette) => palette.id),
      assets: matched.slice(0, limit),
      total: matched.length,
    });
  },
};
