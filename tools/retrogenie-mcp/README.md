# tools/retrogenie-mcp

A custom MCP server (`stdio`) that lets Kiro use the same console, schema, engine, and verification code the app uses, so it can scaffold, verify, and preview its own work.

## Registered Tools

| Tool | Status | Does |
|---|---|---|
| `validate_cartridge` | active | validates a recipe, `shareText`, or `templateId` against schema limits and size budgets |
| `boot_cartridge` | active | runs a recipe cartridge headless for N frames and reports crashes and final hash |
| `render_frame` | active | renders a recipe cartridge frame as a scaled PNG image and ASCII preview |
| `scaffold_cartridge` | active | creates `cartridges/<slug>/` from `cartridges/hello-ghost/` atomically |
| `list_console_assets` | active | lists console `LIMITS`, palette ids, and assets under `assets/library/` |
| `verify_cartridge` | active | runs typecheck, lint, and isolated child determinism checks on a code cartridge |
| `render_preview` | active | runs a code cartridge headlessly in a child process and returns a scaled PNG and ASCII preview |
| `open_playable_preview` | active | discovers the running `@retrogenie/web` dev server and returns `?cart=<slug>` or the start command |

- **Depends on:** `console`, `schema`, `engines`, `cartridge`, `devkit`, the MCP SDK, `zod`, and `tsx` (to run TypeScript cartridges).
- **Registration:** `.kiro/settings/mcp.json` (`node tools/retrogenie-mcp/bin/retrogenie-mcp.mjs`).
- **Folder name:** D-20.
- **Status:** active. All eight tools are registered. `apply_edit`, `list_vocabulary`, and `render_ascii_preview` were planned early and never built: `render_preview` returns the ASCII block itself.
- **CLI:** `pnpm verify:cartridge <slug>` (or `--all`, `--changed`) runs the same checks as `verify_cartridge`. The save hook in `.kiro/hooks/verify-cartridge-on-save.json` calls `--changed` after Kiro saves a file under `cartridges/`. The hook does not fire on a save you make in the editor yourself, so run the command by hand then.
- **Used by:** Kiro through `.kiro/settings/mcp.json`, and the Dev Kit Power in `powers/retrogenie-dev-kit/`. The Power's `mcp.json` needs an absolute server path after install (see its README).
