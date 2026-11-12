# RetroGenie — Visual UI Concept & End-State Mockups

> Concept visualization of how the complete **RetroGenie** PWA will look at the end of development, derived from the console spec, art style guide, haunted voice guide, and product overview.

---

## 1. Mobile-First Handheld Studio (Portrait PWA)

![Mobile Handheld Studio](./01-mobile-studio-play.jpg)

- **Top:** The **160 × 144** virtual console screen (`20 × 18` tiles of `8 × 8` pixels, 60 fps, 4 shades) running the active cartridge (default: *Haunted Forest Runner*).
- **Middle:** Large, multi-touch handheld controls (**D-pad**, **A**, **B**, **Start**, **Select**) with haptic feedback and scroll/zoom lock during play.
- **Bottom:** The **Genie Studio** drawer featuring a prominent **Mic button** (voice-first), text input fallback, offline preset wish chips (`haunted forest`, `double jump`, `low gravity`), and an in-character genie reply.
- **Navigation:** `Play`, `Templates`, `Camera`, `Shelf`, and `Link`.

---

## 2. Desktop Layout & The Four 4-Shade Palettes

![Desktop Centered Handheld and 4-Shade Palettes](./02-desktop-and-palettes.jpg)

- **Desktop View:** The exact same portrait handheld UI centered like a physical console resting on a haunted arcade tabletop (no separate desktop app).
- **Four Original Palettes:** Assets store shade indices (`0–3`) rather than final colors, so switching skins recolors any game across **Graveyard Green**, **Haunted Purple**, **Pumpkin Dusk**, and **Bone White**.

---

## 3. Template Gallery & All 4 Game Engines

![Template Gallery and 4 Game Engines](./03-templates-four-engines.jpg)

Players start from starter cartridges built on four deterministic engines:
1. **`platformer`** — *Haunted Forest Runner*, *Coin Cavern*, *Ghost Flap*
2. **`top_down`** — *Crypt Crawler*, *Maze of Mirrors*, *Treasure Hunt*
3. **`catcher_runner`** — *Falling Pumpkins*, *Graveyard Dash*
4. **`battle`** — *Ghost Duel* (single-player and Link Cable PvP)

---

## 4. Camera-to-Sprite Studio

![Camera-to-Sprite Studio Pipeline](./04-camera-to-sprite.jpg)

1. **Capture:** Square crop from the phone's front/back camera (or desktop webcam).
2. **Dither & Palette:** Grayscale + contrast stretch, then dither with **Bayer 4×4**, **Floyd–Steinberg**, or **Atkinson** into one of the four 4-shade palettes *(4th swatch represents **Bone White**)*.
3. **16×16 Touch Editor:** Finger-friendly pixel touch-up tools (Pencil, Eraser, Flip).
4. **Drop Into Game:** Assign the sprite directly to the `Player`, `Enemy`, `Item`, or `Portrait` slot and play immediately.

---

## 5. Cartridge Shelf, Sharing, QR Codes & Remix Lineage

![Cartridge Shelf, Share Sheet, and Remix Lineage](./05-cartridge-shelf-share.jpg)

- **Cartridge Shelf:** Collectible digital cartridges with original spooky-cute pixel labels (*Crypt Crawler*, *Pumpkin Panic*, *Moonlit Maze*), compressed up to **64 KB** and cached offline via the PWA service worker.
- **Share & Remix Sheet:** Short share link, native share sheet trigger, scannable **QR code** for in-person phone-to-phone passing, and a visible **Remix Lineage** chain linking every remix back to its source cartridge.

---

## 6. Virtual Link Cable (Two-Phone Turn-Based Battle & Trade)

![Virtual Link Cable Multiplayer Battle and Trade](./06-link-cable-battle.jpg)

- Connects two smartphones over a WebSocket relay using a fixed 60 Hz deterministic simulation and turn-based action log so both screens stay identically synced across Android Chrome and iPhone Safari.
- Players battle in ***Ghost Duel*** using their custom dithered sprites/monsters or trade items and sprites directly between cartridges.

---

## 7. Genie Limits, Visual Rule Blocks & 4-Channel Audio

![Visual Recipe Editor, Genie Dialogue, and 4-Channel Audio](./07-recipe-and-genie-blocks.jpg)

- **Honest Refusals:** Wishes outside console capabilities (like 3D or racing) receive a kind, in-character refusal plus the closest playable alternative (e.g., top-down chase).
- **Visual Rule Blocks:** Kid-friendly `WHEN [Trigger] (+ IF Condition) → [Actions]` blocks alongside toggles for player abilities (`jump`, `double_jump`, `flap`, `walk_4way`) and gravity—never exposing raw JSON or code.
- **4-Channel Chiptune Audio Slots:** Synthesized Web Audio controls for **Pulse 1**, **Pulse 2**, **Wave**, and **Noise**.

