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
| `open_playable_preview` | active | returns the `?cart=<slug>` URL of the `@retrogenie/web` dev server, and starts the server (`pnpm --filter @retrogenie/web dev`, in the background) when none runs |

- **Depends on:** `console`, `schema`, `engines`, `cartridge`, `devkit`, the MCP SDK, `zod`, and `tsx` (to run TypeScript cartridges).
- **Registration:** `.kiro/settings/mcp.json` (`node tools/retrogenie-mcp/bin/retrogenie-mcp.mjs`). The Power starts it through its own launcher (below).
- **Folder name:** D-20.
- **Status:** active. All eight tools are registered. `apply_edit`, `list_vocabulary`, and `render_ascii_preview` were planned early and never built: `render_preview` returns the ASCII block itself.
- **CLI:** `pnpm verify:cartridge <slug>` (or `--all`, `--changed`) runs the same checks as `verify_cartridge`. The save hook in `.kiro/hooks/verify-cartridge-on-save.json` calls `--changed` after Kiro saves a file under `cartridges/`. The hook does not fire on a save you make in the editor yourself, so run the command by hand then.
- **Dev server:** `pnpm devkit` starts the web dev server (or finds the one that runs) and prints the preview URL of each cartridge. `open_playable_preview` uses the same code (`ensureDevServer`), waits up to 30 seconds for the ping, and otherwise tells you to run `pnpm devkit`. `RETROGENIE_DEV_URL` (localhost only) points both at a server on another port.
- **Finding the checkout:** `RETROGENIE_ROOT` names the repo root. `bin/retrogenie-mcp.mjs` defaults it to the checkout it sits in. The Power's launcher `powers/retrogenie-dev-kit/bin/launch.mjs` sets it first from the environment, then by walking up from the working directory (and from the workspace folders Kiro records in `storage.json`) to a folder that holds `tools/retrogenie-mcp`, and starts this server as a child process.
- **Used by:** Kiro through `.kiro/settings/mcp.json`, and the Dev Kit Power in `powers/retrogenie-dev-kit/`, whose `mcp.json` runs `${PLUGIN_ROOT}/bin/launch.mjs` so an installed copy needs no hand edit.
