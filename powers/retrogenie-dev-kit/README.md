# RetroGenie Dev Kit Power

This Power works only inside a RetroGenie checkout. Its MCP server and skills use files in the repo, so installing it in another project gives skills whose tools will not start.

## Install from a local path

1. Open the Kiro IDE and open the Powers panel.
2. Choose **Add Custom Power**, then **Import power from a folder**.
3. Select the `powers/retrogenie-dev-kit` folder of your RetroGenie checkout.
4. Open a new chat and ask for a code cartridge or a playtest. Words such as `retrogenie` or `code cartridge` activate the Power.

Kiro copies the Power into its own folder when you import it. The bundled `skills/sprite-artist` is a copy of `.kiro/skills/sprite-artist`. Change the repo copy, then run the sync test so the two stay the same.

The Power docs are at https://kiro.dev/docs/powers.

## Skills

- `create-game`: scaffold a code cartridge, write tests first, and verify and preview it.
- `playtest-and-polish`: check the game with `render_preview`, fix each bug class, then polish.
- `sprite-artist`: draw 16 by 16 sprites in the console palette.

## Rules

- Code cartridges are for developers. They never go into a `#c=` link, a QR code, or the phone app.
- Games must be deterministic. Do not use `Math.random`, `Date`, or float trig in game logic.
- The Power never contains secrets or user paths. Keep it that way.
