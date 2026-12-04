import { type Cartridge, cartridgeSizeFns, decodeCartridge } from "@retrogenie/cartridge";
import { buttonForKeyCode } from "@retrogenie/console";
import { type EditContext, SCHEMA_LIMITS, type ValidRecipe } from "@retrogenie/schema";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import patternIndex from "../../../templates/patterns/_index.json";
import { createAudioSynth } from "./audio-synth";
import { CameraModal } from "./camera-modal";
import { CartridgeRack } from "./cartridge-rack";
import { Controls } from "./controls";
import { DesktopFrame } from "./desktop-frame";
import { Display } from "./display";
import { createGameHost } from "./game-host";
import { createWishRunner } from "./genie-client";
import { GenieDrawer } from "./genie-drawer";
import {
  cartridgeWithGenie,
  type GenieState,
  genieAfterWish,
  genieFromCartridge,
  genieToSend,
} from "./genie-state";
import { createInputSource } from "./input-source";
import { LinkSheet } from "./link-sheet";
import { createLocalStorageShelf } from "./local-storage-shelf";
import { type OpenLinkDeps, openLink } from "./open-link";
import { PixelIcon } from "./pixel-icon";
import {
  loadPatternCatalog,
  loadSeedCatalog,
  loadShelfTemplates,
  orderSeeds,
  type Seed,
} from "./seed-catalog";
import { ShareModal } from "./share-modal";
import { createSeedMatcher } from "./share-view";
import { listShelf, removeFromShelf, saveToShelf } from "./shelf";
import { StartScreen } from "./start-screen";

// Console skins, in the order the palette button cycles through them. Stealth is the default for a first visit. Each one is a block of CSS
// variables in styles.css, keyed by data-theme on the page.
const THEMES = ["stealth", "navy", "dmg", "purple"] as const;
type Theme = (typeof THEMES)[number];
const THEME_KEY = "retrogenie_skin";
// Blocked or private storage must never stop the console from starting.
function readTheme(): Theme {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    return THEMES.find((t) => t === saved) ?? "stealth";
  } catch {
    return "stealth";
  }
}
const loadedCatalog = loadSeedCatalog();
// The rack shows the best games first (SHELF_ORDER). Lookups by id do not depend on the order.
const catalog = { ...loadedCatalog, seeds: orderSeeds(loadedCatalog.seeds) };

// The shelf reads localStorage only when a call runs, so a blocked store fails inside the shelf's try/catch.
const shelfStorage = createLocalStorageShelf();

// Built once from the shipped games. A Map lookup means no key such as "__proto__" can match.
const shippedSeeds = catalog.seeds.filter((s) => s.shipped);
const shippedRecipes = new Map(shippedSeeds.map((s) => [s.id, s.recipe] as const));
const findSeed = (shelfId: string): ValidRecipe | null => shippedRecipes.get(shelfId) ?? null;
const seedIdFor = createSeedMatcher(shippedSeeds);

const windowLinkDeps = (): OpenLinkDeps => ({
  hash: window.location.hash,
  pathAndSearch: window.location.pathname + window.location.search,
  decode: decodeCartridge,
  replaceUrl: (url) => window.history.replaceState(window.history.state, "", url),
  findSeed,
});
// Runs once at import, so React Strict Mode cannot read the fragment twice.
const initialLink = openLink(windowLinkDeps());

// The hero maker is enabled for testing doodle capture with photoToSprite.
const CAMERA_ENABLED = false;
// Shared by the genie and the camera, so both apply edits under the same limits.
// The catalog is the same list the genie route holds: the patterns, then the six shelf games the
// genie switches to (D-109). The route chooses the game and the app applies the same ops to it.
const editCtx: EditContext = {
  catalog: [...loadPatternCatalog(), ...loadShelfTemplates()],
  limits: SCHEMA_LIMITS,
  sizeFns: cartridgeSizeFns,
};
// The genie's default pattern (D-103). Shown to no one and never booted as a game. It stands in
// for the drawer when no game is picked, so the drawer always has a recipe to read.
function defaultPatternOf(catalog: EditContext["catalog"]): ValidRecipe {
  const found = catalog.find((p) => p.id === patternIndex.defaultId);
  if (found === undefined) {
    throw new Error("templates/patterns has no valid default pattern. Check _index.json.");
  }
  return found.recipe;
}
const defaultPatternRecipe = defaultPatternOf(editCtx.catalog);
// One runner for the page, so its pending flag covers every tap. The genie route is the only
// network call the drawer makes.
const wishRunner = createWishRunner({
  ctx: editCtx,
  online: () => navigator.onLine,
  post: (body, signal) =>
    fetch("/api/genie", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      signal,
    }),
  timeoutMs: 90_000,
});

export function App() {
  const input = useMemo(createInputSource, []);
  const synth = useMemo(createAudioSynth, []);
  // Browsers, iOS above all, start audio only after a tap.
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [paused, setPaused] = useState(false);
  // Home is the cartridge rack. Play is the handheld.
  const [view, setView] = useState<"home" | "play">("home");
  const [composing, setComposing] = useState(false);
  // Empty until the player picks a game, so home runs with no booted game.
  const [seedId, setSeedId] = useState("");
  // Picking the same game again restarts it.
  const [round, setRound] = useState(0);
  // The recipe after genie wishes. Null means the picked seed as it ships.
  const [working, setWorking] = useState<ValidRecipe | null>(null);
  // D-112: set when the genie made the working game. Cleared by any game that has none.
  const [genie, setGenie] = useState<GenieState>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // Saved cartridges shown on the home grid. Read again each time the player goes home.
  const [saved, setSaved] = useState(() => listShelf(shelfStorage).entries);
  // The opened link: a preview, a failure line, or nothing. linkRef holds the controller that owns it.
  const linkRef = useRef(initialLink);
  const [incoming, setIncoming] = useState(initialLink.state);
  // Any sheet pauses the game and takes the keyboard. The failure line is only a note.
  const sheetOpen =
    view !== "play" || drawerOpen || cameraOpen || shareOpen || incoming.kind === "preview";
  const seed = catalog.seeds.find((s) => s.id === seedId);
  const activeRecipe = working ?? seed?.recipe ?? null;

  const host = useMemo(
    // The round counter is the restart trigger, not a value used inside the factory.
    // Each applied wish changes activeRecipe, which reboots the host once.
    () => (activeRecipe ? createGameHost(activeRecipe, Date.now()) : null),
    [activeRecipe, round],
  );

  // A new or restarted game starts running, whatever the last one was doing.
  useEffect(() => setPaused(false), [host]);

  // A link opened into a tab that is already running replaces the held one.
  useEffect(() => {
    const onHashChange = () => {
      const next = openLink(windowLinkDeps());
      if (next.state.kind === "idle") return;
      linkRef.current = next;
      input.releaseAll();
      setShareOpen(false);
      setDrawerOpen(false);
      setIncoming(next.state);
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [input]);

  // A new or restarted game must not inherit the last game's sound.
  useEffect(() => synth.silence(), [synth, host]);

  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
      // Typing in the wish box belongs to the box. The drawer also pauses the game, so no game key counts.
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (sheetOpen) return;
      const button = buttonForKeyCode(e.code);
      if (!button) return;
      e.preventDefault();
      // Start belongs to the host: it pauses and never reaches the game.
      if (button === "start") {
        if (e.type === "keydown" && !e.repeat) setPaused((p) => !p);
        return;
      }
      if (e.type === "keydown") input.press(`key:${e.code}`, button);
      else input.release(`key:${e.code}`);
    };
    const letGo = () => input.releaseAll();
    window.addEventListener("keydown", keyboard);
    window.addEventListener("keyup", keyboard);
    window.addEventListener("blur", letGo);
    return () => {
      window.removeEventListener("keydown", keyboard);
      window.removeEventListener("keyup", keyboard);
      window.removeEventListener("blur", letGo);
    };
  }, [input, sheetOpen]);

  // Before paint, so a saved skin never flashes the default one.
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // The skin still applies for this visit.
    }
  }, [theme]);
  const cycleTheme = () =>
    setTheme((current) => THEMES[(THEMES.indexOf(current) + 1) % THEMES.length] ?? "stealth");
  const toggleMute = () => {
    synth.setMuted(!muted);
    setMuted(!muted);
  };

  // Opening the drawer drops any held button and pauses the game. Closing resumes it.
  const openDrawer = () => {
    setComposing(false);
    input.releaseAll();
    setPaused(true);
    setShareOpen(false);
    setDrawerOpen(true);
  };
  const closeDrawer = () => {
    setDrawerOpen(false);
    setPaused(false);
  };

  // Home's "Create with Genie": the same drawer, set to compose a whole game.
  const openCompose = () => {
    input.releaseAll();
    setComposing(true);
    setShareOpen(false);
    setDrawerOpen(true);
  };
  const playSeed = (picked: Seed) => {
    input.releaseAll();
    setSeedId(picked.id);
    setWorking(null);
    setGenie(null);
    setRound((r) => r + 1);
    setPaused(false);
    setView("play");
  };
  const goHome = () => {
    // A game changed by the genie goes onto the shelf when the player leaves it. The same game
    // saves to the same id, so this never makes duplicates. A full shelf just skips it.
    if (working) saveToShelf(shelfStorage, cartridgeWithGenie(working, genie));
    setSaved(listShelf(shelfStorage).entries);
    input.releaseAll();
    synth.silence();
    setShareOpen(false);
    setDrawerOpen(false);
    setView("home");
  };
  const applyWish = (next: ValidRecipe, outcome: Parameters<typeof genieAfterWish>[1]) => {
    setWorking(next);
    setGenie((current) => genieAfterWish(current, outcome, composing));
    // A composed game is a new game: close the drawer and go play it.
    if (composing) {
      setDrawerOpen(false);
      setPaused(false);
      setView("play");
    }
  };
  const openCamera = () => {
    input.releaseAll();
    setPaused(true);
    setCameraOpen(true);
  };
  const closeCamera = () => {
    setCameraOpen(false);
    setPaused(false);
  };

  const openShare = () => {
    input.releaseAll();
    setDrawerOpen(false);
    setShareOpen(true);
  };
  // One way to boot a cartridge from a link or the shelf: its recipe becomes the working recipe.
  const playCartridge = (cartridge: Cartridge<ValidRecipe>) => {
    input.releaseAll();
    setWorking(cartridge.recipe);
    setGenie(genieFromCartridge(cartridge));
    setShareOpen(false);
    setPaused(false);
    setView("play");
  };
  // play() hands the cartridge over once, so a double tap boots once and a closed preview never boots.
  const playIncoming = () => {
    const cartridge = linkRef.current.play();
    if (cartridge === null) return;
    playCartridge(cartridge);
    linkRef.current.dismiss();
    setIncoming(linkRef.current.state);
  };
  const closeIncoming = () => {
    linkRef.current.dismiss();
    setIncoming(linkRef.current.state);
  };

  if (!started) {
    return (
      <StartScreen
        onStart={() => {
          void synth.unlock();
          setStarted(true);
        }}
      />
    );
  }

  // Only the play view needs a booted game. Home shows the rack even when nothing is booted.
  const booted = activeRecipe !== null && host !== null ? { recipe: activeRecipe, host } : null;
  if (view === "play" && booted === null) {
    return (
      <DesktopFrame phone skin={theme} onSkin={setTheme}>
        <p className="empty">The cartridges are asleep. Try again soon.</p>
      </DesktopFrame>
    );
  }

  const iconButtons = (
    <div className="dock">
      <button type="button" className="icon-btn" aria-label="Home" title="Home" onClick={goHome}>
        <PixelIcon name="home" />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={muted ? "Sound off" : "Sound on"}
        aria-pressed={muted}
        title={muted ? "Sound off" : "Sound on"}
        onClick={toggleMute}
      >
        <PixelIcon name={muted ? "soundOff" : "soundOn"} />
      </button>
      <button
        type="button"
        className="icon-btn icon-btn-genie"
        aria-label="Genie"
        title="Genie"
        aria-expanded={drawerOpen}
        aria-controls="genie-drawer"
        onClick={openDrawer}
      >
        <PixelIcon name="lamp" size={30} />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label="Share"
        title="Share"
        aria-expanded={shareOpen}
        aria-controls="share-modal"
        onClick={openShare}
      >
        <PixelIcon name="share" />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label="Change console skin"
        title="Change console skin"
        onClick={cycleTheme}
      >
        <PixelIcon name="palette" />
      </button>
      {CAMERA_ENABLED ? (
        <button
          type="button"
          className="icon-btn"
          aria-label="Camera"
          title="Camera"
          aria-expanded={cameraOpen}
          aria-controls="camera-modal"
          onClick={openCamera}
        >
          <PixelIcon name="cart" />
        </button>
      ) : null}
    </div>
  );
  return (
    <DesktopFrame phone={view === "home"} skin={theme} onSkin={setTheme}>
      <main className={view === "home" ? "home" : "handheld"}>
        {view === "home" ? (
          <CartridgeRack
            seeds={catalog.seeds}
            saved={saved}
            onPlaySeed={playSeed}
            onPlaySaved={playCartridge}
            onRemoveSaved={(id) => {
              removeFromShelf(shelfStorage, id);
              setSaved(listShelf(shelfStorage).entries);
            }}
            onCreate={openCompose}
          />
        ) : booted === null ? null : (
          <>
            <Display
              host={booted.host}
              input={input}
              synth={synth}
              paletteId={booted.recipe.skin.palette}
              title={booted.recipe.title}
              genie={genie}
              paused={paused || sheetOpen}
              onResume={() => setPaused(false)}
              onRestart={() => setRound((r) => r + 1)}
            />
            <Controls input={input} onStart={() => setPaused((p) => !p)} />
            {iconButtons}
          </>
        )}
        <GenieDrawer
          open={drawerOpen}
          recipe={activeRecipe ?? defaultPatternRecipe}
          mode={composing ? "compose" : "edit"}
          runner={wishRunner}
          genie={genieToSend(genie)}
          onApply={applyWish}
          onClose={closeDrawer}
        />
        <ShareModal
          open={shareOpen}
          recipe={activeRecipe ?? defaultPatternRecipe}
          genie={genie}
          seedIdFor={seedIdFor}
          onClose={() => setShareOpen(false)}
        />
        <LinkSheet
          state={incoming}
          storage={shelfStorage}
          onPlay={playIncoming}
          onClose={closeIncoming}
        />
        {CAMERA_ENABLED ? (
          <CameraModal
            open={cameraOpen}
            recipe={activeRecipe ?? defaultPatternRecipe}
            ctx={editCtx}
            onApply={(next) => setWorking(next)}
            onClose={closeCamera}
          />
        ) : null}
      </main>
    </DesktopFrame>
  );
}
