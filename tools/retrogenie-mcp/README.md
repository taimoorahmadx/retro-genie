# tools/retrogenie-mcp

A custom MCP server that lets Kiro use the same code the app uses, so it can check and see its own work.

Planned tools:
| Tool | Does |
|---|---|
| `validate_cartridge` | lists schema and limit errors |
| `boot_cartridge` | runs a cartridge headless for N frames and reports crashes |
| `render_frame` | returns an image of frame N so Kiro can see the result |
| `render_ascii_preview` | returns frame N as text, one character per shade, with an optional 2× downscale to save tokens |
| `apply_edit` | runs the app's edit pipeline on a cartridge |
| `list_vocabulary` | returns the current triggers, conditions, and actions |

- **Depends on:** `console`, `schema`, `engines`, `cartridge`, `genie`.
- **Registration:** `.kiro/settings/mcp.json`, added when the server first runs.
- **Folder name:** D-20.
- **Status:** not started. Planned for week 1, after the console and schema exist.
