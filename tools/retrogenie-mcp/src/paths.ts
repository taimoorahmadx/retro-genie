import { existsSync, lstatSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SCHEMA_LIMITS } from "@retrogenie/schema";

const SLUG_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const DEFAULT_REPO_ROOT = path.resolve(fileURLToPath(new URL("../../..", import.meta.url)));

/** Returns the RetroGenie repository root directory. */
export function repoRoot(): string {
  const fromEnv = process.env.RETROGENIE_ROOT?.trim();
  return fromEnv ? path.resolve(fromEnv) : DEFAULT_REPO_ROOT;
}

/** Validates and returns a cartridge slug, throwing if it violates the slug rules or id limit. */
export function parseSlug(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("Invalid cartridge slug: expected a string.");
  }
  if (raw.length === 0 || raw.length > SCHEMA_LIMITS.idLengthMax || !SLUG_RE.test(raw)) {
    throw new Error(
      `Invalid cartridge slug "${raw}". Expected lowercase kebab-case starting with a-z, up to ${SCHEMA_LIMITS.idLengthMax} chars.`,
    );
  }
  return raw;
}

function isInsideDir(baseDir: string, targetPath: string): boolean {
  const rel = path.relative(baseDir, targetPath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/** Resolves `cartridges/<slug>` under `root` and guards against symlink escapes via `realpath`. */
export function cartridgePath(slug: string, root: string = repoRoot()): string {
  const safeSlug = parseSlug(slug);
  const cartridgesDir = path.resolve(root, "cartridges");
  const target = path.resolve(cartridgesDir, safeSlug);

  if (!isInsideDir(cartridgesDir, target)) {
    throw new Error(`Cartridge path escapes cartridges directory: "${safeSlug}".`);
  }

  const stat = lstatSync(target, { throwIfNoEntry: false });
  if (stat) {
    const baseReal = existsSync(cartridgesDir) ? realpathSync(cartridgesDir) : cartridgesDir;
    const targetReal = realpathSync(target);
    if (!isInsideDir(baseReal, targetReal)) {
      throw new Error(`Cartridge path escapes cartridges directory via symlink: "${safeSlug}".`);
    }
  }

  return target;
}

