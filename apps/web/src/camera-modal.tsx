// The selfie modal: pick or snap a photo, see it as a 4-shade sprite in the game's palette,
// then drop it into the hero's art slot. It owns capture state only. The app owns the recipe and
// the host, and hands over the recipe, the edit context, and callbacks.
// Vibe-coded (docs/deferred.md row 7). The pure steps are tested in camera-ops.test.ts.
import type { PixelBuffer } from "@retrogenie/camera";
import { DEFAULT_PALETTE_ID, PALETTES } from "@retrogenie/console";
import type { EditContext, ValidRecipe } from "@retrogenie/schema";
import { type ChangeEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { liveCameraAvailable, pixelsFromFile, pixelsFromVideo, stopStream } from "./camera-capture";
import {
  applySelfie,
  type DitherMode,
  makeSelfieSprite,
  privacyLine,
  spriteToRgba,
} from "./camera-ops";

interface CameraModalProps {
  readonly open: boolean;
  readonly recipe: ValidRecipe;
  readonly ctx: EditContext;
  readonly onApply: (recipe: ValidRecipe) => void;
  readonly onClose: () => void;
}

const INTRO_LINE = "Show me your face! I'll turn it into your hero.";
const SHY_LINE = "The camera is shy. Pick a photo instead?";
const SNAP_FAILED_LINE = "The camera isn't ready yet. Try again in a moment.";
const DECODING_LINE = "Summoning…";

export function CameraModal({ open, recipe, ctx, onApply, onClose }: CameraModalProps) {
  const [pixels, setPixels] = useState<PixelBuffer | null>(null);
  const [dither, setDither] = useState<DitherMode>("atkinson");
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // Bumped on every stop, so a getUserMedia that resolves after a close or a retake is discarded.
  const liveToken = useRef(0);
  const liveAvailable = useMemo(liveCameraAvailable, []);

  const stopLive = () => {
    liveToken.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    setLive(false);
  };

  // Closing wipes the photo from memory and releases the camera. Nothing carries over to the next open.
  useEffect(() => {
    if (open) {
      headingRef.current?.focus();
      return;
    }
    liveToken.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    setLive(false);
    setPixels(null);
    setNote("");
    setBusy(false);
  }, [open]);

  // The camera light must go off if the page goes away with the modal open.
  useEffect(
    () => () => {
      stopStream(streamRef.current);
    },
    [],
  );

  useEffect(() => {
    const video = videoRef.current;
    if (live && video && streamRef.current) {
      video.srcObject = streamRef.current;
      void video.play().catch(() => setNote(SNAP_FAILED_LINE));
    }
  }, [live]);

  const sprite = useMemo(
    () => (pixels ? makeSelfieSprite(pixels, dither, recipe) : null),
    [pixels, dither, recipe],
  );

  const colors = useMemo(
    () =>
      (
        PALETTES.find((p) => p.id === recipe.skin.palette) ??
        PALETTES.find((p) => p.id === DEFAULT_PALETTE_ID) ??
        PALETTES[0]
      ).colors,
    [recipe.skin.palette],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx2d = canvas?.getContext("2d");
    if (!canvas || !ctx2d || !sprite?.ok) return;
    const { size } = sprite.value;
    canvas.width = size;
    canvas.height = size;
    ctx2d.putImageData(new ImageData(spriteToRgba(sprite.value, colors), size, size), 0, 0);
  }, [sprite, colors]);

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    // Cleared so picking the same photo twice still fires a change.
    input.value = "";
    if (!file) return;
    stopLive();
    setNote("");
    setBusy(true);
    try {
      setPixels(await pixelsFromFile(file));
    } catch {
      setPixels(null);
      setNote("I couldn't read that photo. Try another one?");
    } finally {
      setBusy(false);
    }
  };

  const startLive = async () => {
    setNote("");
    setPixels(null);
    const token = ++liveToken.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });
      if (token !== liveToken.current) {
        stopStream(stream);
        return;
      }
      streamRef.current = stream;
      setLive(true);
    } catch {
      if (token === liveToken.current) setNote(SHY_LINE);
    }
  };

  const snap = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) {
      setNote(SNAP_FAILED_LINE);
      return;
    }
    try {
      setPixels(pixelsFromVideo(video));
      setNote("");
    } catch {
      setNote(SNAP_FAILED_LINE);
    }
    stopLive();
  };

  const retake = () => {
    stopLive();
    setPixels(null);
    setNote("");
  };

  const drop = () => {
    if (!sprite?.ok) return;
    const applied = applySelfie(recipe, sprite.value, ctx);
    if (!applied.ok) {
      setNote(applied.say);
      return;
    }
    onApply(applied.value);
    onClose();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") onClose();
  };

  const size = recipe.player.size;
  const line = busy ? DECODING_LINE : sprite && !sprite.ok ? sprite.say : note;
  const canDrop = sprite?.ok === true && !busy;

  return (
    <section
      id="camera-modal"
      className={open ? "camera-modal open" : "camera-modal"}
      role="dialog"
      aria-modal="true"
      aria-label="Selfie camera"
      aria-hidden={!open}
      inert={!open}
      onKeyDown={onKeyDown}
    >
      <div className="cam-head">
        <h2 className="cam-title" ref={headingRef} tabIndex={-1}>
          Camera
        </h2>
        <button type="button" className="cam-btn" onClick={onClose}>
          Close
        </button>
      </div>

      <div className="cam-stage">
        <video
          ref={videoRef}
          className="cam-video"
          hidden={!live}
          playsInline
          muted
          autoPlay
          aria-label="Live camera"
        />
        {sprite?.ok ? (
          <canvas
            ref={canvasRef}
            className="cam-preview"
            role="img"
            aria-label="Your sprite, as the game will show it"
          />
        ) : null}
        {!live && !sprite?.ok ? <p className="cam-intro">{INTRO_LINE}</p> : null}
      </div>

      <div className="cam-row">
        <label className="cam-btn cam-file-label">
          Take photo
          <input
            className="cam-file"
            type="file"
            accept="image/*"
            capture="user"
            onChange={(event) => void onFile(event)}
          />
        </label>
        {liveAvailable && !live ? (
          <button type="button" className="cam-btn" onClick={() => void startLive()}>
            Live camera
          </button>
        ) : null}
        {live ? (
          <button type="button" className="cam-btn cam-primary" onClick={snap}>
            Snap
          </button>
        ) : null}
        <button
          type="button"
          className="cam-btn"
          onClick={retake}
          disabled={!pixels && !live && !note}
        >
          Retake
        </button>
      </div>

      <fieldset className="cam-row cam-fieldset">
        <legend className="cam-sr">Sprite look</legend>
        <button
          type="button"
          className="cam-btn cam-toggle"
          aria-pressed={dither === "atkinson"}
          onClick={() => setDither("atkinson")}
        >
          Soft
        </button>
        <button
          type="button"
          className="cam-btn cam-toggle"
          aria-pressed={dither === "bayer"}
          onClick={() => setDither("bayer")}
        >
          Dotty
        </button>
      </fieldset>

      <p className="cam-line" role="status" aria-live="polite">
        {line}
      </p>
      <p className="cam-privacy">{privacyLine(size)}</p>

      <button
        type="button"
        className="cam-btn cam-primary cam-drop"
        onClick={drop}
        disabled={!canDrop}
      >
        Drop into Game
      </button>
    </section>
  );
}
