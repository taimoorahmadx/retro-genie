import { type Cartridge, cartridgeSizeFns, decodeCartridge } from "@retrogenie/cartridge";
import { buttonForKeyCode } from "@retrogenie/console";
import { type EditContext, SCHEMA_LIMITS, type ValidRecipe } from "@retrogenie/schema";
import { useEffect, useMemo, useRef, useState } from "react";
import { createAudioSynth } from "./audio-synth";
import { CameraModal } from "./camera-modal";
import { Controls } from "./controls";
import { Display } from "./display";
import { createGameHost } from "./game-host";
import { createWishRunner } from "./genie-client";
import { GenieDrawer } from "./genie-drawer";
import { createInputSource } from "./input-source";
import { LinkSheet } from "./link-sheet";
import { createLocalStorageShelf } from "./local-storage-shelf";
import { type OpenLinkDeps, openLink } from "./open-link";
import { loadSeedCatalog } from "./seed-catalog";
import { ShareModal } from "./share-modal";
import { ShelfPanel } from "./shelf-panel";

const catalog = loadSeedCatalog();

// The shelf reads localStorage only when a call runs, so a blocked store fails inside the shelf's try/catch.
const shelfStorage = createLocalStorageShelf();

const windowLinkDeps = (): OpenLinkDeps => ({
  hash: window.location.hash,
  pathAndSearch: window.location.pathname + window.location.search,
  decode: decodeCartridge,
  replaceUrl: (url) => window.history.replaceState(window.history.state, "", url),
});
// Runs once at import, so React Strict Mode cannot read the fragment twice.
const initialLink = openLink(windowLinkDeps());

// The hero maker is deferred (D-89, docs/deferred.md). The code is kept, built, and tested. Setting
// this to true brings the Camera button and the modal back. Nothing else needs to change.
const CAMERA_ENABLED = false;
// Shared by the genie and the camera, so both apply edits under the same limits.
const editCtx: EditContext = {
  catalog: catalog.seeds.map((s) => ({ id: s.id, recipe: s.recipe })),
  limits: SCHEMA_LIMITS,
  sizeFns: cartridgeSizeFns,
};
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
  timeoutMs: 15_000,
});

export function App() {
  const input = useMemo(createInputSource, []);
  const synth = useMemo(createAudioSynth, []);
  // Browsers, iOS above all, start audio only after a tap.
  const [started, setStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [seedId, setSeedId] = useState(catalog.seeds[0]?.id ?? "");
  // Picking the same game again restarts it.
  const [round, setRound] = useState(0);
  // The recipe after genie wishes. Null means the picked seed as it ships.
  const [working, setWorking] = useState<ValidRecipe | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shelfOpen, setShelfOpen] = useState(false);
  // The opened link: a preview, a failure line, or nothing. linkRef holds the controller that owns it.
  const linkRef = useRef(initialLink);
  const [incoming, setIncoming] = useState(initialLink.state);
  // Any sheet pauses the game and takes the keyboard. The failure line is only a note.
  const sheetOpen =
    drawerOpen || cameraOpen || shareOpen || shelfOpen || incoming.kind === "preview";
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
      setShelfOpen(false);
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

  const toggleMute = () => {
    synth.setMuted(!muted);
    setMuted(!muted);
  };

  // Opening the drawer drops any held button and pauses the game. Closing resumes it.
  const openDrawer = () => {
    input.releaseAll();
    setPaused(true);
    setShareOpen(false);
    setShelfOpen(false);
    setDrawerOpen(true);
  };
  const closeDrawer = () => {
    setDrawerOpen(false);
    setPaused(false);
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
    setShelfOpen(false);
    setDrawerOpen(false);
    setShareOpen(true);
  };
  const openShelf = () => {
    input.releaseAll();
    setShareOpen(false);
    setDrawerOpen(false);
    setShelfOpen(true);
  };

  // One way to boot a cartridge from a link or the shelf: its recipe becomes the working recipe.
  const playCartridge = (cartridge: Cartridge<ValidRecipe>) => {
    input.releaseAll();
    setWorking(cartridge.recipe);
    setShareOpen(false);
    setShelfOpen(false);
    setPaused(false);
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
      <main className="start">
        <button
          type="button"
          className="start-button"
          onClick={() => {
            void synth.unlock();
            setStarted(true);
          }}
        >
          Tap to Start
        </button>
      </main>
    );
  }

  if (!activeRecipe || !host) {
    return <p className="empty">The cartridges are asleep. Try again soon.</p>;
  }

  return (
    <main className="handheld">
      <Display
        host={host}
        input={input}
        synth={synth}
        paletteId={activeRecipe.skin.palette}
        title={activeRecipe.title}
        paused={paused || sheetOpen}
        onRestart={() => setRound((r) => r + 1)}
      />
      <Controls input={input} onStart={() => setPaused((p) => !p)} />
      <div className="picker">
        <select
          value={seedId}
          onChange={(e) => {
            setSeedId(e.target.value);
            setWorking(null);
          }}
          aria-label="Game"
        >
          {catalog.seeds.map((s) => (
            <option key={s.id} value={s.id}>
              {s.title}
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setRound((r) => r + 1)}>
          Restart
        </button>
        <button type="button" aria-pressed={muted} onClick={toggleMute}>
          {muted ? "Sound off" : "Sound on"}
        </button>
        <button
          type="button"
          className="genie-open"
          aria-expanded={drawerOpen}
          aria-controls="genie-drawer"
          onClick={openDrawer}
        >
          Genie
        </button>
        {CAMERA_ENABLED ? (
          <button
            type="button"
            className="camera-open"
            aria-expanded={cameraOpen}
            aria-controls="camera-modal"
            onClick={openCamera}
          >
            Camera
          </button>
        ) : null}
      </div>
      <div className="picker picker-actions">
        <button
          type="button"
          aria-expanded={shareOpen}
          aria-controls="share-modal"
          onClick={openShare}
        >
          Share
        </button>
        <button
          type="button"
          aria-expanded={shelfOpen}
          aria-controls="shelf-panel"
          onClick={openShelf}
        >
          Shelf
        </button>
      </div>
      <div className="grille" aria-hidden="true" />
      <GenieDrawer
        open={drawerOpen}
        recipe={activeRecipe}
        runner={wishRunner}
        onApply={(next) => setWorking(next)}
        onClose={closeDrawer}
      />
      <ShareModal open={shareOpen} recipe={activeRecipe} onClose={() => setShareOpen(false)} />
      <ShelfPanel
        open={shelfOpen}
        storage={shelfStorage}
        recipe={activeRecipe}
        onPlay={playCartridge}
        onClose={() => setShelfOpen(false)}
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
          recipe={activeRecipe}
          ctx={editCtx}
          onApply={(next) => setWorking(next)}
          onClose={closeCamera}
        />
      ) : null}
    </main>
  );
}
