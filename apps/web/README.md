# apps/web

The RetroGenie PWA: studio, editor, template gallery, cartridge shelf, on-screen controls, camera capture, and the Link Cable screen. It adapts the console's framebuffer and audio events to canvas and Web Audio.

- **Owning specs:** `studio-ui-and-haunted-skin` (UI), `camera-to-sprite` (CS, capture UI). PWA shell scope: D-17.
- **May use:** every package.
- **Status:** not started. No code until the owning spec's tasks say so.
- **Play-test build:** `VITE_PLAYTEST_BUILD=1 pnpm --filter @retrogenie/web build` shows every Arcade Shelf game with a "Not play-tested" badge, as in development. Without it, only games shipped in `templates/PLAYTESTS.md` appear.