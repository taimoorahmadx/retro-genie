import { buttonForKeyCode } from "@retrogenie/console";
import { useEffect, useMemo, useState } from "react";
import { createAudioSynth } from "./audio-synth";
import { Controls } from "./controls";
import { Display } from "./display";
import { createGameHost } from "./game-host";
import { createInputSource } from "./input-source";
import { loadSeedCatalog } from "./seed-catalog";

const catalog = loadSeedCatalog();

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
  const seed = catalog.seeds.find((s) => s.id === seedId);

  const host = useMemo(
    // The round counter is the restart trigger, not a value used inside the factory.
    () => (seed ? createGameHost(seed.recipe, Date.now()) : null),
    [seed, round],
  );

  // A new or restarted game starts running, whatever the last one was doing.
  useEffect(() => setPaused(false), [host]);

  // A new or restarted game must not inherit the last game's sound.
  useEffect(() => synth.silence(), [synth, host]);

  useEffect(() => {
    const keyboard = (e: KeyboardEvent) => {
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
  }, [input]);

  const toggleMute = () => {
    synth.setMuted(!muted);
    setMuted(!muted);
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

  if (!seed || !host) {
    return <p className="empty">The cartridges are asleep. Try again soon.</p>;
  }

  return (
    <main className="handheld">
      <Display
        host={host}
        input={input}
        synth={synth}
        paletteId={seed.recipe.skin.palette}
        title={seed.title}
        paused={paused}
        onRestart={() => setRound((r) => r + 1)}
      />
      <Controls input={input} onStart={() => setPaused((p) => !p)} />
      <div className="picker">
        <select value={seedId} onChange={(e) => setSeedId(e.target.value)} aria-label="Game">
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
      </div>
      <div className="grille" aria-hidden="true" />
    </main>
  );
}
