// A desktop-only wrapper around the app (not part of any spec). On a phone, the wrappers are
// layout-neutral (display: contents in styles.css) and the side panels are not rendered, so the
// phone UI is exactly what it was. On a wide screen that is not touch-first, the home screen sits inside a thin
// phone bezel and the play screen keeps its own handheld body, with a pitch panel on the left and
// a keyboard guide and QR code on the right. Judges open the link on a laptop, and nobody can guess
// the keys, so the guide matters.
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { GenieMascot } from "./pixel-icon";
import { QrCanvas } from "./qr-canvas";
// Keep this identical to the media query in styles.css (the "desktop frame" block).
export const DESKTOP_QUERY =
  "(min-width: 1100px) and (min-height: 600px) and (not (pointer: coarse))";
function matchesDesktop(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(DESKTOP_QUERY).matches
    : false;
}
function useIsDesktop(): boolean {
  const [wide, setWide] = useState(matchesDesktop);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia(DESKTOP_QUERY);
    const onChange = () => setWide(query.matches);
    query.addEventListener("change", onChange);
    onChange();
    return () => query.removeEventListener("change", onChange);
  }, []);
  return wide;
}
const KEYS: readonly { readonly action: string; readonly keys: readonly string[] }[] = [
  { action: "Move", keys: ["←", "↑", "↓", "→", "or", "W", "A", "S", "D"] },
  { action: "A button", keys: ["K", "or", "X"] },
  { action: "B button", keys: ["J", "or", "Z"] },
  { action: "Start", keys: ["Enter"] },
  { action: "Select", keys: ["Shift"] },
];
export type SkinId = "navy" | "dmg" | "stealth" | "purple";
// The same four skins as the console and the dev cart route. Each dot shows the skin's body colour
// and its A/B button colour, copied from styles.css.
const SKINS: readonly {
  readonly id: SkinId;
  readonly label: string;
  readonly body: string;
  readonly button: string;
}[] = [
  { id: "stealth", label: "Stealth", body: "#2d313b", button: "#0fbf8a" },
  { id: "navy", label: "Navy", body: "#2b3a55", button: "#c8473f" },
  { id: "dmg", label: "DMG", body: "#a7acb6", button: "#a82046" },
  { id: "purple", label: "Purple", body: "#3a2b52", button: "#5a437f" },
];
interface SkinPickerProps {
  readonly skin: SkinId;
  readonly onSkin: (id: SkinId) => void;
}
function SkinPicker({ skin, onSkin }: SkinPickerProps) {
  const current = SKINS.find((entry) => entry.id === skin);
  return (
    <div className="desk-skins">
      <p className="desk-skins-label">Console skin: {current?.label ?? "Stealth"}</p>
      <div className="desk-skins-row">
        {SKINS.map(({ id, label, body, button }) => (
          <button
            key={id}
            type="button"
            className="desk-skin-dot"
            title={`Skin: ${label}`}
            aria-label={`Skin: ${label}`}
            aria-pressed={skin === id}
            onClick={() => onSkin(id)}
            style={{ background: `linear-gradient(135deg, ${body} 55%, ${button} 55%)` }}
          />
        ))}
      </div>
    </div>
  );
}
function PitchPanel({ skin, onSkin }: SkinPickerProps) {
  return (
    <aside className="desk-side desk-pitch" aria-label="About RetroGenie">
      <div className="desk-hero">
        <GenieMascot size={150} />
        <p className="desk-kicker">
          <span>WISH</span>
          <span>REMIX</span>
          <span>PLAY</span>
        </p>
      </div>
      <div className="desk-divider" aria-hidden="true" />
      <SkinPicker skin={skin} onSkin={onSkin} />
      <p className="desk-credit">Built with Kiro for Kiroween 2026</p>
    </aside>
  );
}
function KeysPanel() {
  const [qrFailed, setQrFailed] = useState(false);
  const onQrFailed = useCallback(() => setQrFailed(true), []);
  const link = `${window.location.origin}/`;
  return (
    <aside className="desk-side desk-keys" aria-label="Keyboard controls">
      <h2 className="desk-card-title">Controls</h2>
      <dl className="desk-keylist">
        {KEYS.map((row) => (
          <div key={row.action} className="desk-keyrow">
            <dt>{row.action}</dt>
            <dd>
              {row.keys.map((key, i) =>
                key === "or" ? (
                  <span key={`${key}-${i}`} className="desk-or">
                    or
                  </span>
                ) : (
                  <kbd key={`${key}-${i}`} className="desk-key">
                    {key}
                  </kbd>
                ),
              )}
            </dd>
          </div>
        ))}
      </dl>
      {qrFailed ? null : (
        <div className="desk-qr">
          <div className="desk-qr-code">
            <QrCanvas link={link} onFailed={onQrFailed} />
          </div>
          <p className="desk-copy">Works best on a phone. Scan to open it there.</p>
        </div>
      )}
    </aside>
  );
}
// Decoration only: the side buttons and the glass sheen of an iPhone-style body. There is no
// Dynamic Island, because it would sit on top of the app's own header.
function PhoneBody() {
  return (
    <>
      <span className="desk-btn desk-btn-action" aria-hidden="true" />
      <span className="desk-btn desk-btn-vol-up" aria-hidden="true" />
      <span className="desk-btn desk-btn-vol-down" aria-hidden="true" />
      <span className="desk-btn desk-btn-power" aria-hidden="true" />
      <span className="desk-sheen" aria-hidden="true" />
    </>
  );
}
interface DesktopFrameProps {
  // True for the home screen: a thin phone bezel around the rack. The play screen is a console
  // body already, so it gets no bezel.
  readonly phone: boolean;
  // The console skin, the same state the Skin button on the handheld cycles.
  readonly skin: SkinId;
  readonly onSkin: (id: SkinId) => void;
  readonly children: ReactNode;
}
export function DesktopFrame({ phone, skin, onSkin, children }: DesktopFrameProps) {
  const desktop = useIsDesktop();
  return (
    <div className="desk">
      {desktop ? <PitchPanel skin={skin} onSkin={onSkin} /> : null}
      <div className={phone ? "desk-stage desk-phone" : "desk-stage"}>
        <div className="desk-screen">{children}</div>
        {phone && desktop ? <PhoneBody /> : null}
      </div>
      {desktop ? <KeysPanel /> : null}
    </div>
  );
}
