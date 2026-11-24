// The home view: a two-column grid of cartridges, like a handheld emulator library. The first tile
// wishes up a new game. Every other tile is a game: tap it to play.

import type { Cartridge } from "@retrogenie/cartridge";
import { DEFAULT_PALETTE_ID, PALETTES, toRgba } from "@retrogenie/console";
import type { ValidRecipe } from "@retrogenie/schema";
import { useEffect, useRef, useState } from "react";
import { ARCADE_ASLEEP, NOT_PLAYTESTED } from "./cartridge-lines";
import { createGameHost, FRAME_MS } from "./game-host";
import { GenieBadge } from "./genie-badge";
import { GenieMascot, PixelIcon, PixelWordmark, SparklesIcon } from "./pixel-icon";
import type { Seed } from "./seed-catalog";
import type { ShelfEntry } from "./shelf";

const WIDTH = 160;
const HEIGHT = 144;
// Runs half a second of the game with no input, so the cover shows the level and not a blank start.
const COVER_FRAMES = 30;
function drawCover(canvas: HTMLCanvasElement, recipe: ValidRecipe) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const palette = (
    PALETTES.find((p) => p.id === recipe.skin.palette) ??
    PALETTES.find((p) => p.id === DEFAULT_PALETTE_ID) ??
    PALETTES[0]
  ).colors;
  const host = createGameHost(recipe, 1);
  host.advance(FRAME_MS * COVER_FRAMES, () => 0);
  const image = ctx.createImageData(WIDTH, HEIGHT);
  toRgba(host.render(), palette, image.data);
  ctx.putImageData(image, 0, 0);
}
// A cover is drawn once, when its tile first scrolls near the screen, so a long shelf opens fast.
function CoverArt({ recipe }: { recipe: ValidRecipe }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    if (typeof IntersectionObserver === "undefined") {
      drawCover(canvas, recipe);
      return;
    }
    const watcher = new IntersectionObserver(
      (hits) => {
        if (hits.some((h) => h.isIntersecting)) {
          drawCover(canvas, recipe);
          watcher.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    watcher.observe(canvas);
    return () => watcher.disconnect();
  }, [recipe]);
  return (
    <canvas
      ref={ref}
      className="cover"
      width={WIDTH}
      height={HEIGHT}
      role="img"
      aria-label="Game preview"
    />
  );
}
type SavedEntry = Extract<ShelfEntry, { ok: true }>;
interface CartridgeRackProps {
  readonly seeds: readonly Seed[];
  readonly saved: readonly ShelfEntry[];
  readonly onPlaySeed: (seed: Seed) => void;
  readonly onPlaySaved: (cartridge: Cartridge<ValidRecipe>) => void;
  readonly onRemoveSaved: (id: string) => void;
  readonly onCreate: () => void;
  readonly onCycleSkin: () => void;
}
function Tile({
  recipe,
  title,
  badge,
  genie,
  no,
  onPlay,
}: {
  recipe: ValidRecipe;
  title: string;
  badge: string;
  genie?: Cartridge["genie"];
  no: number;
  onPlay: () => void;
}) {
  return (
    <button type="button" className="tile" aria-label={`Play ${title}`} onClick={onPlay}>
      <span className="tile-top">
        <span className="tile-no">{String(no).padStart(2, "0")}</span>
        <span className="tile-badge">{badge}</span>
        <span className="tile-dashes" aria-hidden="true" />
      </span>
      <span className="tile-screen">
        <CoverArt recipe={recipe} />
      </span>
      <GenieBadge genie={genie} />
      <span className="tile-foot">
        <span className="tile-name">{title}</span>
        <span className="tile-go" aria-hidden="true">
          <PixelIcon name="play" size={10} />
        </span>
      </span>
    </button>
  );
}
export function CartridgeRack({
  seeds,
  saved,
  onPlaySeed,
  onPlaySaved,
  onRemoveSaved,
  onCreate,
  onCycleSkin,
}: CartridgeRackProps) {
  // Removing takes two taps, so a stray tap never deletes a kid's game.
  const [armed, setArmed] = useState<string | null>(null);
  const savedOk = saved.filter((e): e is SavedEntry => e.ok);
  const removeButton = (entry: SavedEntry) => (
    <button
      type="button"
      className={armed === entry.id ? "tile-remove armed" : "tile-remove"}
      aria-label={`Remove ${entry.title}`}
      onClick={() => {
        if (armed !== entry.id) {
          setArmed(entry.id);
          return;
        }
        setArmed(null);
        onRemoveSaved(entry.id);
      }}
    >
      {armed === entry.id ? "Sure?" : "×"}
    </button>
  );
  return (
    <div className="home-scroll">
      <header className="home-head">
        <div className="home-brand">
          <GenieMascot size={60} />
          <h1 className="home-title">
            <PixelWordmark text="RETRO" pixel={3} />
            <PixelWordmark text="GENIE" pixel={3} />
          </h1>
        </div>
        <div className="home-actions">
          <button
            type="button"
            className="skin-toggle"
            aria-label="Change console skin"
            title="Change console skin"
            onClick={onCycleSkin}
          >
            <PixelIcon name="palette" size={22} />
          </button>
          <button type="button" className="wish-cta" onClick={onCreate}>
            <SparklesIcon size={18} />
            <span className="wish-cta-text">WISH A GAME</span>
          </button>
        </div>
      </header>
      <section className="home-section" aria-labelledby="my-wishes">
        <h2 className="section-title" id="my-wishes">
          My Wishes
          <span className="section-count">({savedOk.length})</span>
        </h2>
        {savedOk.length === 0 ? (
          <p className="wishes-empty">No wished games yet. Tap Wish a Game to craft one.</p>
        ) : (
          <ul className="shelf-row">
            {savedOk.map((entry, i) => (
              <li key={entry.id} className="tile-wrap">
                <Tile
                  recipe={entry.cartridge.recipe}
                  title={entry.title}
                  badge={entry.cartridge.lineage ? "Remix" : "Saved"}
                  genie={entry.cartridge.genie}
                  no={i + 1}
                  onPlay={() => onPlaySaved(entry.cartridge)}
                />
                {removeButton(entry)}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="home-section" aria-labelledby="starter-pack">
        <h2 className="section-title" id="starter-pack">
          Starter Pack
          <span className="section-count">({seeds.length})</span>
        </h2>
        {seeds.length === 0 ? (
          <p className="wishes-empty">{ARCADE_ASLEEP}</p>
        ) : (
          <ul className="grid">
            {seeds.map((seed, i) => (
              // Unshipped games only show in development builds (D-102).
              <li key={seed.id} className="tile-wrap">
                <Tile
                  recipe={seed.recipe}
                  title={seed.title}
                  badge={seed.shipped ? "Starter" : NOT_PLAYTESTED}
                  no={i + 1}
                  onPlay={() => onPlaySeed(seed)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
