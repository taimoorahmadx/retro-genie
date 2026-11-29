import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { SCHEMA_LIMITS } from "@retrogenie/schema";
import { z } from "zod";
import { cartridgePath, parseSlug } from "../paths";
import { toolError, toolJson } from "../recipe-input";
import type { ToolContext, ToolDef, ToolResult } from "../registry";

const ScaffoldCartridgeInput = z.object({
  slug: z.string(),
  title: z.string().optional(),
});

export interface ScaffoldFileOps {
  readonly writeFile?: (filePath: string, content: string) => unknown;
}

function toTitleCase(slug: string): string {
  return slug
    .split("-")
    .map((word) => (word.length > 0 ? word[0]?.toUpperCase() + word.slice(1) : ""))
    .join(" ");
}

function toPascalCase(slug: string): string {
  return slug
    .split("-")
    .map((word) => (word.length > 0 ? word[0]?.toUpperCase() + word.slice(1) : ""))
    .join("");
}

function resolveTitle(slug: string, rawTitle: string | undefined): string {
  if (rawTitle !== undefined) {
    const trimmed = rawTitle.trim();
    if (trimmed.length === 0) {
      throw new Error("Invalid title: expected a non-empty string.");
    }
    if (trimmed.length > SCHEMA_LIMITS.titleLengthMax) {
      throw new Error(
        `Invalid title: length ${trimmed.length} exceeds titleLengthMax (${SCHEMA_LIMITS.titleLengthMax}).`,
      );
    }
    return trimmed;
  }

  const derived = toTitleCase(slug);
  return derived.length > SCHEMA_LIMITS.titleLengthMax
    ? derived.slice(0, SCHEMA_LIMITS.titleLengthMax).trimEnd()
    : derived;
}

function applyTemplateReplacements(
  content: string,
  slug: string,
  title: string,
  pascal: string,
): string {
  return content
    .replaceAll("hello-ghost", slug)
    .replaceAll("Hello Ghost", title)
    .replaceAll("HELLO GHOST", title)
    .replaceAll("HelloGhost", pascal);
}

/**
 * Scaffolds a new code cartridge under `cartridges/<slug>/` from `cartridges/hello-ghost/`.
 * Writes into a temporary folder first and renames in one step so failures leave no partial folder.
 */
export async function scaffoldCartridge(
  args: z.infer<typeof ScaffoldCartridgeInput>,
  ctx: ToolContext,
  ops?: ScaffoldFileOps,
): Promise<ToolResult> {
  let slug: string;
  let title: string;
  let targetDir: string;
  try {
    slug = parseSlug(args.slug);
    title = resolveTitle(slug, args.title);
    targetDir = cartridgePath(slug, ctx.repoRoot);
  } catch (err) {
    return toolError(err instanceof Error ? err.message : String(err));
  }

  if (existsSync(targetDir)) {
    return toolError(`Cartridge "${slug}" already exists at cartridges/${slug}.`);
  }

  const cartridgesDir = path.dirname(targetDir);
  const templateDir = path.join(cartridgesDir, "hello-ghost");
  if (!existsSync(templateDir)) {
    return toolError("Template cartridge cartridges/hello-ghost does not exist.");
  }

  const files = readdirSync(templateDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .sort();

  const pascal = toPascalCase(slug);
  const writeFile =
    ops?.writeFile ??
    ((filePath: string, content: string) => writeFileSync(filePath, content, "utf8"));
  const tempDir = mkdtempSync(path.join(cartridgesDir, `.tmp-${slug}-`));

  try {
    for (const file of files) {
      const source = readFileSync(path.join(templateDir, file), "utf8");
      const transformed = applyTemplateReplacements(source, slug, title, pascal);
      writeFile(path.join(tempDir, file), transformed);
    }
    renameSync(tempDir, targetDir);
  } catch (err) {
    rmSync(tempDir, { recursive: true, force: true });
    return toolError(
      `Failed to scaffold cartridge "${slug}": ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  return toolJson({
    created: files.map((file) => `cartridges/${slug}/${file}`),
  });
}

export const scaffoldCartridgeTool: ToolDef<typeof ScaffoldCartridgeInput> = {
  name: "scaffold_cartridge",
  description:
    "Scaffolds a new code cartridge under cartridges/<slug>/ from the hello-ghost starter.",
  input: ScaffoldCartridgeInput,
  run: (args, ctx) => scaffoldCartridge(args, ctx),
};
