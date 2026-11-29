// Imports a cartridge's index.ts and checks its `cartridge` export. Spec: dev-kit, task 4.8.
// Guards must already be installed, so a clock read during import is recorded too.
import path from "node:path";
import { type CodeCartridge, isCodeCartridge } from "@retrogenie/devkit";

export type LoadResult =
  | { readonly ok: true; readonly cartridge: CodeCartridge<unknown> }
  | { readonly ok: false; readonly detail: string };

export async function loadCartridge(slugDir: string): Promise<LoadResult> {
  let mod: Record<string, unknown>;
  try {
    mod = (await import(/* @vite-ignore */ path.join(slugDir, "index.ts"))) as Record<
      string,
      unknown
    >;
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
  if (mod.cartridge === undefined) {
    return { ok: false, detail: 'export "cartridge" is missing' };
  }
  if (!isCodeCartridge(mod.cartridge)) {
    return { ok: false, detail: 'export "cartridge" is not a code cartridge' };
  }
  return { ok: true, cartridge: mod.cartridge };
}
