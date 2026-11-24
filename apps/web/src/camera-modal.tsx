// The hero maker: snap or pick a photo and the genie reads off your look (a person, a cat, a dog,
// or a ghost, with hair, colors, and so on). A pixel hero with a two frame walk appears in the
// game's palette. Every trait stays editable, so a wrong guess, an offline phone, or no photo at
// all still ends in a good hero. The app owns the recipe and the host. This owns capture state.
// Vibe-coded (docs/deferred.md row 7). The pure steps are tested in camera-ops.test.ts,
// avatar-client.test.ts, and avatar-fields.test.ts.
import {
  type AvatarTraits,
  avatarFrames,
  cleanTraits,
  DEFAULT_TRAITS,
  type PixelBuffer,
  photoToSprite,
  type SpriteTiles,
} from "@retrogenie/camera";
import { DEFAULT_PALETTE_ID, PALETTES } from "@retrogenie/console";
import type { EditContext, ValidRecipe } from "@retrogenie/schema";
import { type ChangeEvent, type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { fieldsFor } from "./avatar-fields";
import {
  liveCameraAvailable,
  pixelBufferFromFile,
  pixelBufferFromVideo,
  stopStream,
} from "./camera-capture";
import { applyAvatar, privacyLine, spriteToRgba } from "./camera-ops";

interface CameraModalProps {
  readonly open: boolean;
  readonly recipe: ValidRecipe;
  readonly ctx: EditContext;
  readonly onApply: (recipe: ValidRecipe) => void;
  readonly onClose: () => void;
}

const INTRO_LINE = "Snap a doodle or pick a photo to turn it into your 8-bit hero!";
const SHY_LINE = "The camera is shy. Pick a photo instead?";
const SNAP_FAILED_LINE = "The camera isn't ready yet. Try again in a moment.";
const READING_LINE = "Dithering…";
const COULD_NOT_READ_LINE = "I couldn't read that photo. Try another one?";
// The same pace the engine uses for art frames: one frame every 8 game frames at 60 Hz.
const PREVIEW_FRAME_MS = 133;

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function CameraModal({ open, recipe, ctx, onApply, onClose }: CameraModalProps) {
  const [traits, setTraits] = useState<AvatarTraits>(DEFAULT_TRAITS);
  const [ditheredSprite, setDitheredSprite] = useState<SpriteTiles | null>(null);
  const [live, setLive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [frame, setFrame] = useState<0 | 1>(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // Bumped on every stop and every new photo, so a camera or a model reply that arrives late is dropped.
  const liveToken = useRef(0);
  const readToken = useRef(0);
  const liveAvailable = useMemo(liveCameraAvailable, []);

  const stopLive = () => {
    liveToken.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    setLive(false);
  };

  // Closing releases the camera, drops any pending reply, and forgets the look. Nothing carries over.
  useEffect(() => {
    if (open) {
      headingRef.current?.focus();
      return;
    }
    liveToken.current += 1;
    readToken.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    setLive(false);
    setTraits(DEFAULT_TRAITS);
    setDitheredSprite(null);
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

  // The walk preview. Players who ask for less motion see the first frame only.
  useEffect(() => {
    if (!open || prefersReducedMotion()) {
      setFrame(0);
      return;
    }
    const timer = setInterval(() => setFrame((f) => (f === 0 ? 1 : 0)), PREVIEW_FRAME_MS);
    return () => clearInterval(timer);
  }, [open]);

  const size = recipe.player.size;
  const frames = useMemo(
    () => (ditheredSprite ? [ditheredSprite, ditheredSprite] : avatarFrames(traits, size)),
    [ditheredSprite, traits, size],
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
    if (!canvas || !ctx2d) return;
    canvas.width = size;
    canvas.height = size;
    ctx2d.putImageData(new ImageData(spriteToRgba(frames[frame], colors), size, size), 0, 0);
  }, [frames, frame, colors, size]);

  // One path for a picked file and a live snapshot: dither directly to a 16x16 Game Boy sprite.
  const read = async (makePixelBuffer: () => Promise<PixelBuffer> | PixelBuffer) => {
    const token = ++readToken.current;
    setNote("");
    setBusy(true);
    try {
      const buffer = await makePixelBuffer();
      if (token !== readToken.current) return;
      const outcome = photoToSprite(buffer, { size });
      if (outcome.ok) {
        setDitheredSprite(outcome.value);
        setNote("Doodle captured! Hit 'Drop into Game'.");
      } else {
        setNote(`Couldn't dither photo (${outcome.error.code}). Try another!`);
      }
    } catch {
      if (token === readToken.current) setNote(COULD_NOT_READ_LINE);
    } finally {
      if (token === readToken.current) setBusy(false);
    }
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    // Cleared so picking the same photo twice still fires a change.
    input.value = "";
    if (!file) return;
    stopLive();
    void read(() => pixelBufferFromFile(file));
  };

  const startLive = async () => {
    setNote("");
    const token = ++liveToken.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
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
    const buffer = pixelBufferFromVideo(video);
    stopLive();
    void read(() => buffer);
  };

  const drop = () => {
    const applied = applyAvatar(recipe, frames, ctx);
    if (!applied.ok) {
      setNote(applied.say);
      return;
    }
    onApply(applied.value);
    onClose();
  };

  const change = (key: keyof AvatarTraits, value: string | boolean) =>
    setTraits((current) => cleanTraits({ ...current, [key]: value }));

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape") onClose();
  };

  const line = busy ? READING_LINE : note || INTRO_LINE;

  return (
    <section
      id="camera-modal"
      className={open ? "camera-modal open" : "camera-modal"}
      role="dialog"
      aria-modal="true"
      aria-label="Hero maker"
      aria-hidden={!open}
      inert={!open}
      onKeyDown={onKeyDown}
    >
      <div className="cam-head">
        <h2 className="cam-title" ref={headingRef} tabIndex={-1}>
          Make your hero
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
        <canvas
          ref={canvasRef}
          className="cam-preview"
          hidden={live}
          role="img"
          aria-label="Your hero, walking"
        />
      </div>

      <div className="cam-row">
        <label className="cam-btn cam-file-label">
          Take photo
          <input
            className="cam-file"
            type="file"
            accept="image/*"
            capture="user"
            disabled={busy}
            onChange={onFile}
          />
        </label>
        {liveAvailable && !live ? (
          <button
            type="button"
            className="cam-btn"
            disabled={busy}
            onClick={() => void startLive()}
          >
            Live camera
          </button>
        ) : null}
        {live ? (
          <>
            <button type="button" className="cam-btn cam-primary" onClick={snap}>
              Snap
            </button>
            <button type="button" className="cam-btn" onClick={stopLive}>
              Cancel
            </button>
          </>
        ) : null}
      </div>

      {!ditheredSprite ? (
        <div className="cam-fields">
          {fieldsFor(traits.subject).map((field) =>
            field.kind === "toggle" ? (
              <button
                key={field.key}
                type="button"
                className="cam-btn cam-toggle"
                aria-pressed={traits[field.key]}
                onClick={() => change(field.key, !traits[field.key])}
              >
                {field.label}
              </button>
            ) : (
              <label key={field.key} className="cam-field">
                <span>{field.label}</span>
                <select
                  value={String(traits[field.key])}
                  onChange={(event) => change(field.key, event.target.value)}
                >
                  {field.options.map((option) => (
                    <option key={String(option.value)} value={String(option.value)}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            ),
          )}
        </div>
      ) : null}

      <p className="cam-line" role="status" aria-live="polite">
        {line}
      </p>
      <p className="cam-privacy">
        {ditheredSprite
          ? "Dithered locally on device. Your photo never leaves your browser."
          : privacyLine(size)}
      </p>

      <button type="button" className="cam-btn cam-primary cam-drop" onClick={drop} disabled={busy}>
        Drop into Game
      </button>
    </section>
  );
}
