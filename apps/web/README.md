# apps/web
The RetroGenie web app (Vite and React, client side only). It adapts the console's framebuffer and audio events to a canvas and Web Audio, and holds the genie drawer, the share sheet, the cartridge rack, the camera hero maker, and the on-screen controls.

- **Specs:** the app was vibe-coded in chat and has no spec of its own. Its pure logic sits under the specs `cartridge-format` (shelf, share, link preview), `ai-edit-pipeline` (genie client), `camera-to-sprite` (camera), `arcade-shelf` (seed catalog and play-test gate), and `dev-kit` (the generic sim host and the dev route).
- **May use:** every package. See `docs/architecture.md`, section 12, for the parts of the app.
- **Status:** shipped. It deploys on Vercel as static files plus one function, `/api/genie`. `vercel.json` runs `scripts/build-vercel-output.mjs` after `vite build`. The script writes `.vercel/output` (the static files and the function, which is `apps/api/src/vercel-function.ts` bundled into one file). The Vercel project needs `GEMINI_API_KEY` set and its Root Directory set to `apps/web`.

## What is in `src/`
| Area | Files |
|---|---|
| App shell | `main.tsx`, `app.tsx`, `styles.css` (four console skins) |
| Play | `sim-host.ts` (generic fixed-step host), `game-host.ts` (Arcade engine adapter), `display.tsx`, `controls.tsx`, `input-source.ts`, `audio-synth.ts` |
| Genie | `genie-client.ts` (presets, `/api/genie` post, replies), `genie-drawer.tsx`, `genie-state.ts`, `genie-badge.tsx` |
| Cartridges | `shelf.ts` and `local-storage-shelf.ts` (24 saved games), `open-link.ts` and `link-sheet.tsx` (preview of an opened link), `share-modal.tsx`, `qr-plan.ts` and `qr-canvas.tsx`, `cartridge-rack.tsx` (the home grid) |
| Catalog | `seed-catalog.ts` (the shelf games and patterns, and the play-test gate), `playtests.ts` |
| Camera | `camera-modal.tsx`, `camera-capture.ts`, `camera-ops.ts` |
| Dev only | `dev/cart-route.tsx` and friends: plays a code cartridge at `?cart=<slug>`. Loaded behind `import.meta.env.DEV`, and a test scans the production bundle to prove it is absent |

## Commands
From the repo root:
- `pnpm --filter @retrogenie/web dev`: the dev server. `vite-api-proxy.ts` serves `/api/genie` and `/api/avatar` with the same handler code as `apps/api`. Put `GEMINI_API_KEY` in the repo-root `.env` (see `.env.example`). Without it, the genie falls back to Workers AI when `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` are set, and otherwise answers 503, so the drawer shows preset chips.
- `pnpm --filter @retrogenie/web build`: the production build. Only Arcade Shelf games with a `ship` verdict and a `pass` content review in `templates/PLAYTESTS.md` appear, with no "Not play-tested" badge. All seven have one. Set `VITE_PLAYTEST_BUILD=1` to list every game with the badge, for example to try a new game before its verdict.
- `pnpm --filter @retrogenie/web test` and `pnpm --filter @retrogenie/web typecheck`.
- `vite preview` serves the built files only. It has no `/api`.

## Device features
Camera, Web Share, clipboard, and the service worker are feature-detected and degrade quietly. The service worker (`public/sw.js`) precaches the app shell and never caches `/api/*`. There is no speech input, vibration, or wake lock.
