# RetroGenie Dev Kit Power

This Power works only inside a RetroGenie checkout. Its MCP server and skills use files in the repo, so installing it in another project gives skills whose tools will not start.

## Install from a local path
1. Open your RetroGenie checkout in Kiro and run `pnpm install` once in it.
2. Open the Powers panel, choose **Add Custom Power**, then **Import power from a folder**, and select the `powers/retrogenie-dev-kit` folder.
3. Open a new chat and ask for a code cartridge. Words such as `retrogenie` or `code cartridge` activate the Power, and all 8 tools appear. The first game takes about five minutes: Kiro scaffolds `cartridges/<slug>/`, writes the test first, verifies, and previews it.

Kiro copies the Power into its own folder when you import it, so the Power finds your checkout by itself. Its launcher (`bin/launch.mjs`) uses `RETROGENIE_ROOT` first, then looks upward from the folder Kiro starts it in, then from the workspace folders Kiro has recorded in its own storage file (Kiro starts the server inside the installed copy, so the working directory alone does not help). If no tools appear, set `RETROGENIE_ROOT` to your checkout folder (the one that holds `tools/retrogenie-mcp`) in the environment Kiro starts from, then reload the window. With no checkout found, the launcher exits with one line that says so.

Inside this repo, `.kiro/settings/mcp.json` already registers the same server, so the tools also work without the Power.

The Power docs are at https://kiro.dev/docs/powers.

## Run and check a game
- `pnpm devkit` starts the web dev server and prints the preview URL of each cartridge. The `open_playable_preview` tool starts the server for you when none runs.
- The save hook runs `verify_cartridge` only on Kiro's own saves. A save you make in the editor does not fire it, so check by hand with `pnpm verify:cartridge <slug>`.

The bundled `skills/sprite-artist` is a copy of `.kiro/skills/sprite-artist`. Change the repo copy, then run the sync test so the two stay the same.

## Skills

- `create-game`: scaffold a code cartridge, write tests first, and verify and preview it.
- `playtest-and-polish`: check the game with `render_preview`, fix each bug class, then polish.
- `sprite-artist`: draw 16 by 16 sprites in the console palette.

## Rules

- Code cartridges are for developers. They never go into a `#c=` link, a QR code, or the phone app.
- Games must be deterministic. Do not use `Math.random`, `Date`, or float trig in game logic.
- The Power never contains secrets or user paths. Keep it that way.
