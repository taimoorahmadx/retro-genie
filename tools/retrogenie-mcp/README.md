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

## Planned Tools (not yet implemented)

| Tool | Status | Does |
|---|---|---|
| `render_ascii_preview` | planned (subsumed by `render_preview` ASCII block) | returns frame N as text, one character per shade |
| `apply_edit` | planned | runs the app's edit pipeline on a cartridge |
| `list_vocabulary` | planned | returns the current triggers, conditions, and actions |

- **Depends on:** `console`, `schema`, `engines`, `cartridge`, `devkit`.
- **Registration:** `.kiro/settings/mcp.json` (`node tools/retrogenie-mcp/bin/retrogenie-mcp.mjs`).
- **Folder name:** D-20.
- **Status:** active (all eight Dev Kit and recipe tools registered).
