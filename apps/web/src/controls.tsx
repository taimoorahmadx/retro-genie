// On-screen D-pad, A and B. Each pointer is captured on pointerdown, so a thumb that slides off
// a button keeps it held until lifted, and several fingers work at once.
import type { ButtonName } from "@retrogenie/console";
import type { PointerEvent } from "react";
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
  const update = (e: PointerEvent<HTMLFieldSetElement>) => {
    const [h, v] = padDirections(e);
    const hKey = `${e.pointerId}:h`;
    const vKey = `${e.pointerId}:v`;
    if (h) input.press(hKey, h);
    else input.release(hKey);
    if (v) input.press(vKey, v);
    else input.release(vKey);
  };
  const end = (e: PointerEvent<HTMLFieldSetElement>) => {
    input.release(`${e.pointerId}:h`);
    input.release(`${e.pointerId}:v`);
  };
  return (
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
    />
  );
}

function ActionButton({
  input,
  button,
  label,
}: {
  input: InputSource;
  button: ButtonName;
  label: string;
}) {
  const end = (e: PointerEvent<HTMLButtonElement>) => input.release(`${e.pointerId}`);
  return (
    <button
      type="button"
      className="action"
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
      {label}
    </button>
  );
}

export function Controls({ input }: { input: InputSource }) {
  return (
    <div className="controls">
      <DPad input={input} />
      <div className="actions">
        <ActionButton input={input} button="b" label="B" />
        <ActionButton input={input} button="a" label="A" />
      </div>
    </div>
  );
}
