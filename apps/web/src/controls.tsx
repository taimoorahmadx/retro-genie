// On-screen D-pad, A, B, Select and Start. Each pointer is captured on pointerdown, so a thumb
// that slides off a button keeps it held until lifted, and several fingers work at once.
import type { ButtonName } from "@retrogenie/console";
import type { PointerEvent, ReactNode } from "react";
import type { InputSource } from "./input-source";

// Centre fraction of the D-pad where no direction registers.
const DEAD_ZONE = 0.15;

function padDirections(
  e: PointerEvent<HTMLFieldSetElement>,
): [ButtonName | null, ButtonName | null] {
  const rect = e.currentTarget.getBoundingClientRect();
  const x = (e.clientX - rect.left) / rect.width - 0.5;
  const y = (e.clientY - rect.top) / rect.height - 0.5;
  const h = Math.abs(x) < DEAD_ZONE ? null : x < 0 ? "left" : "right";
  const v = Math.abs(y) < DEAD_ZONE ? null : y < 0 ? "up" : "down";
  return [h, v];
}

function DPad({ input }: { input: InputSource }) {
  // One pointer drives two sources, so a diagonal holds a horizontal and a vertical button.
  // The data attributes only light up the arrows. They never feed the game.
  const update = (e: PointerEvent<HTMLFieldSetElement>) => {
    const [h, v] = padDirections(e);
    const hKey = `${e.pointerId}:h`;
    const vKey = `${e.pointerId}:v`;
    if (h) input.press(hKey, h);
    else input.release(hKey);
    if (v) input.press(vKey, v);
    else input.release(vKey);
    e.currentTarget.dataset.h = h ?? "";
    e.currentTarget.dataset.v = v ?? "";
  };
  const end = (e: PointerEvent<HTMLFieldSetElement>) => {
    input.release(`${e.pointerId}:h`);
    input.release(`${e.pointerId}:v`);
    e.currentTarget.dataset.h = "";
    e.currentTarget.dataset.v = "";
  };
  return (
    // The wrapper carries the shadow, because a clip-path on the fieldset would cut it off.
    <div className="dpad-shadow">
      <fieldset
        className="dpad"
        aria-label="Directions"
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          update(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) update(e);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        <svg className="dpad-body" viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <linearGradient
              id="dpad-grad"
              gradientUnits="userSpaceOnUse"
              x1="15"
              y1="10"
              x2="85"
              y2="90"
            >
              <stop offset="0%" className="dpad-stop-hi" />
              <stop offset="60%" className="dpad-stop-mid" />
              <stop offset="100%" className="dpad-stop-lo" />
            </linearGradient>
          </defs>
          <rect x="33" y="0" width="34" height="100" rx="7" fill="url(#dpad-grad)" />
          <rect x="0" y="33" width="100" height="34" rx="7" fill="url(#dpad-grad)" />
        </svg>
        <span className="arrow arrow-up" aria-hidden="true" />
        <span className="arrow arrow-down" aria-hidden="true" />
        <span className="arrow arrow-left" aria-hidden="true" />
        <span className="arrow arrow-right" aria-hidden="true" />
        <span className="dpad-cup" />
      </fieldset>
    </div>
  );
}

function HoldButton({
  input,
  button,
  label,
  className,
  children,
}: {
  input: InputSource;
  button: ButtonName;
  label: string;
  className: string;
  children?: ReactNode;
}) {
  const end = (e: PointerEvent<HTMLButtonElement>) => input.release(`${e.pointerId}`);
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        input.press(`${e.pointerId}`, button);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      {children}
    </button>
  );
}

interface ControlsProps {
  input: InputSource;
  // Start is the host's: it pauses the game and never reaches the simulation.
  onStart: () => void;
}

export function Controls({ input, onStart }: ControlsProps) {
  return (
    <div className="controls">
      <div className="pad-row">
        <DPad input={input} />
        <div className="ab-well">
          <HoldButton input={input} button="b" label="B" className="action">
            B
          </HoldButton>
          <HoldButton input={input} button="a" label="A" className="action">
            A
          </HoldButton>
        </div>
      </div>
      <div className="meta-row">
        <div className="pill-wrap">
          <HoldButton input={input} button="select" label="Select" className="pill" />
          <span className="pill-label">Select</span>
        </div>
        <div className="pill-wrap">
          <button
            type="button"
            className="pill"
            aria-label="Start"
            onPointerDown={(e) => {
              e.preventDefault();
              onStart();
            }}
          />
          <span className="pill-label">Start</span>
        </div>
      </div>
    </div>
  );
}
