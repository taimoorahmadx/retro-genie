import { PALETTES, type Palette } from "@retrogenie/console";
import { type AssetLibrary, createAssetLibrary } from "@retrogenie/genie";
import { useEffect, useMemo, useRef, useState } from "react";
import rawAssetLibrary from "../../../packages/genie/generated/asset-library.json";
import { GenieMascot } from "./pixel-icon";

const PIXEL_LETTERS: Record<string, readonly string[]> = {
  R: ["#####.", "##..##", "##..##", "#####.", "##.##.", "##..##", "##..##"],
  E: ["######", "##....", "##....", "#####.", "##....", "##....", "######"],
  T: ["######", "..##..", "..##..", "..##..", "..##..", "..##..", "..##.."],
  O: [".####.", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."],
  G: [".####.", "##..##", "##....", "##.###", "##..##", "##..##", ".####."],
  N: ["##..##", "###.##", "######", "##.###", "##..##", "##..##", "##..##"],
  I: ["######", "..##..", "..##..", "..##..", "..##..", "..##..", "######"],
};

const ROW_BAND_CLASS = [
  "logo-band-0",
  "logo-band-1",
  "logo-band-1",
  "logo-band-2",
  "logo-band-2",
  "logo-band-3",
  "logo-band-3",
] as const;

interface PixelCell {
  readonly x: number;
  readonly y: number;
  readonly bandClass: string;
}

function buildWordCells(word: string, offsetY: number): readonly PixelCell[] {
  const cells: PixelCell[] = [];
  for (let i = 0; i < word.length; i++) {
    const ch = word[i];
    if (!ch) continue;
    const rows = PIXEL_LETTERS[ch];
    if (!rows) continue;
    const baseX = i * 7;
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      if (!row) continue;
      const bandClass = ROW_BAND_CLASS[y] ?? "logo-band-2";
      for (let x = 0; x < row.length; x++) {
        if (row[x] === "#") {
          cells.push({ x: baseX + x, y: offsetY + y, bandClass });
        }
      }
    }
  }
  return cells;
}

const RETRO_CELLS = buildWordCells("RETRO", 0);
const GENIE_CELLS = buildWordCells("GENIE", 9);
const ALL_LOGO_CELLS = [...RETRO_CELLS, ...GENIE_CELLS];

function RetroGenieLogo() {
  return (
    <svg
      className="start-logo-svg"
      viewBox="0 0 35 17"
      shapeRendering="crispEdges"
      aria-label="RETRO GENIE"
      role="img"
    >
      <g className="logo-shadow">
        {ALL_LOGO_CELLS.map((c) => (
          <rect key={`s-${c.x}-${c.y}`} x={c.x + 1} y={c.y + 1} width={1} height={1} />
        ))}
      </g>
      <g>
        {ALL_LOGO_CELLS.map((c) => (
          <rect
            key={`p-${c.x}-${c.y}`}
            x={c.x}
            y={c.y}
            width={1}
            height={1}
            className={c.bandClass}
          />
        ))}
      </g>
    </svg>
  );
}

let cachedLibrary: AssetLibrary | null = null;
function getLibrary(): AssetLibrary {
  if (!cachedLibrary) {
    cachedLibrary = createAssetLibrary(rawAssetLibrary);
  }
  return cachedLibrary;
}

function paletteById(id: string): Palette {
  return (PALETTES.find((p) => p.id === id) ?? PALETTES[0]).colors;
}

function hexColor(rgb: number): string {
  return `#${rgb.toString(16).padStart(6, "0")}`;
}

interface SpriteDrawSpec {
  readonly id: string;
  readonly paletteId: string;
  readonly alt: string;
  readonly sizePx: number;
}

function drawLibrarySpriteFrame(
  canvas: HTMLCanvasElement,
  library: AssetLibrary,
  spriteId: string,
  frameIndex: number,
  palette: Palette,
): void {
  const sprite = library.sprites.get(spriteId);
  if (!sprite) return;
  const frame = sprite.frames[frameIndex % sprite.frames.length] ?? sprite.frames[0];
  if (!frame) return;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const size = sprite.size;
  if (canvas.width !== size) canvas.width = size;
  if (canvas.height !== size) canvas.height = size;
  ctx.clearRect(0, 0, size, size);

  const tilesPerRow = size === 16 ? 2 : 1;
  for (let tileIdx = 0; tileIdx < frame.length; tileIdx++) {
    const tileId = frame[tileIdx];
    if (!tileId) continue;
    const rows = library.tiles.get(tileId);
    if (!rows) continue;
    const ox = (tileIdx % tilesPerRow) * 8;
    const oy = Math.floor(tileIdx / tilesPerRow) * 8;
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      if (!row) continue;
      for (let x = 0; x < row.length; x++) {
        const shade = Number(row[x]);
        if (shade !== 1 && shade !== 2 && shade !== 3) continue;
        const rgb = palette[shade - 1];
        if (rgb === undefined) continue;
        ctx.fillStyle = hexColor(rgb);
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  }
}

function LibrarySprite({
  id,
  paletteId,
  alt,
  sizePx,
  frameOffset = 0,
}: SpriteDrawSpec & { readonly frameOffset?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const library = useMemo(() => getLibrary(), []);
  const palette = useMemo(() => paletteById(paletteId), [paletteId]);
  const [frame, setFrame] = useState(frameOffset);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setFrame((f) => (f + 1) % 2);
    }, 220);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawLibrarySpriteFrame(canvas, library, id, frame, palette);
  }, [library, id, frame, palette]);

  return (
    <canvas
      ref={canvasRef}
      width={16}
      height={16}
      className="start-sprite"
      style={{ width: sizePx, height: sizePx }}
      aria-label={alt}
      role="img"
    />
  );
}

const CHASE_CAST: readonly (SpriteDrawSpec & { readonly bobClass: string })[] = [
  {
    id: "hero.chibi_cat",
    paletteId: "snow_white",
    alt: "Chibi cat",
    sizePx: 42,
    bobClass: "chase-bob-a",
  },
  {
    id: "enemy.skater_skull",
    paletteId: "bone_white",
    alt: "Skater skull",
    sizePx: 44,
    bobClass: "chase-bob-b",
  },
  {
    id: "ghost.chaser",
    paletteId: "ocean_blue",
    alt: "Ghost",
    sizePx: 44,
    bobClass: "chase-float-a",
  },
  {
    id: "enemy.slime_blob",
    paletteId: "swamp_green",
    alt: "Slime",
    sizePx: 40,
    bobClass: "chase-bob-a",
  },
  {
    id: "enemy.vampire_bat",
    paletteId: "haunted_purple",
    alt: "Vampire bat",
    sizePx: 42,
    bobClass: "chase-float-b",
  },
  {
    id: "enemy.spooky_jack",
    paletteId: "pumpkin_dusk",
    alt: "Spooky jack",
    sizePx: 44,
    bobClass: "chase-bob-b",
  },
  {
    id: "hero.fire_dragon",
    paletteId: "lava_red",
    alt: "Fire dragon",
    sizePx: 44,
    bobClass: "chase-bob-a",
  },
  {
    id: "enemy.wrapped_mummy",
    paletteId: "desert_gold",
    alt: "Mummy",
    sizePx: 44,
    bobClass: "chase-bob-b",
  },
  {
    id: "hero.retro_ufo",
    paletteId: "ocean_blue",
    alt: "Retro UFO",
    sizePx: 44,
    bobClass: "chase-float-a",
  },
  {
    id: "enemy.horned_imp",
    paletteId: "lava_red",
    alt: "Horned imp",
    sizePx: 42,
    bobClass: "chase-bob-a",
  },
  {
    id: "enemy.skeleton_guard",
    paletteId: "bone_white",
    alt: "Skeleton",
    sizePx: 44,
    bobClass: "chase-bob-b",
  },
  {
    id: "enemy.shadow_reaper",
    paletteId: "mystic_purple",
    alt: "Shadow reaper",
    sizePx: 44,
    bobClass: "chase-float-b",
  },
];

const CHASE_HALF_TRACK = [...CHASE_CAST, ...CHASE_CAST];

export interface StartScreenProps {
  readonly onStart: () => void;
}

export function StartScreen({ onStart }: StartScreenProps) {
  const startedRef = useRef(false);

  const triggerStart = () => {
    if (startedRef.current) return;
    startedRef.current = true;
    onStart();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Shift" ||
        event.key === "Control" ||
        event.key === "Alt" ||
        event.key === "Meta"
      ) {
        return;
      }
      event.preventDefault();
      triggerStart();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the window keydown listener above starts the game for keyboard users
    <main className="start" onClick={triggerStart}>
      <div className="start-stars" aria-hidden="true">
        <span className="start-star s1" />
        <span className="start-star s2" />
        <span className="start-star s3" />
        <span className="start-star s4" />
        <span className="start-star s5" />
      </div>

      <div className="start-hero">
        <div className="start-title-lockup">
          <div className="start-logo-col">
            <RetroGenieLogo />
            <p className="start-tagline">WISH · REMIX · PLAY</p>
          </div>
          <div className="start-mascot-wrap" aria-hidden="true">
            <div className="start-mascot-svg">
              <GenieMascot size={214} />
            </div>
          </div>
        </div>

        <button
          type="button"
          className="start-button"
          onClick={(e) => {
            e.stopPropagation();
            triggerStart();
          }}
        >
          TAP OR PRESS ANY KEY
        </button>
      </div>

      <div className="start-chase-stage" aria-hidden="true">
        <div className="start-chase-track">
          {[0, 1].map((pass) => (
            <div className="start-chase-group" key={pass}>
              {CHASE_HALF_TRACK.map((member, idx) => (
                <div
                  className={`start-chase-actor ${member.bobClass}`}
                  key={`${pass}-${idx}-${member.id}`}
                >
                  <LibrarySprite
                    id={member.id}
                    paletteId={member.paletteId}
                    alt={member.alt}
                    sizePx={member.sizePx}
                    frameOffset={idx % 2}
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="start-ground" />
      </div>
    </main>
  );
}
