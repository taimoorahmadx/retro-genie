// Spec: cartridge-format, task 1.8. Requirements 5.1 to 5.10 (design C10 "share-modal.tsx").
// The share sheet: intro, the link in a read-only text box (also the select-by-hand fallback),
// the QR, Copy link, Share. Title and link are React text or a textarea value, never markup.
import type { ValidRecipe } from "@retrogenie/schema";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { COPIED, COPY_FAILED, QR_TOO_LONG, SHARE_INTRO } from "./cartridge-lines";
import { cartridgeWithGenie, type GenieState } from "./genie-state";
import { COPY_CONFIRM_MS, copyLink, shareLink } from "./link-actions";
import { QrCanvas } from "./qr-canvas";
import { buildShareView } from "./share-view";

interface ShareModalProps {
  readonly open: boolean;
  readonly recipe: ValidRecipe;
  // Set for a genie-made game: it travels inside the link (D-112).
  readonly genie?: GenieState;
  // Shipped games share as seed links. Absent means every game shares as a full #c= link.
  readonly seedIdFor?: (recipe: ValidRecipe) => string | null;
  readonly onClose: () => void;
}

export function ShareModal({ open, recipe, genie = null, seedIdFor, onClose }: ShareModalProps) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState<"copied" | "failed" | null>(null);
  const [qrFailed, setQrFailed] = useState(false);
  const onQrFailed = useCallback(() => setQrFailed(true), []);

  // The link is built each time the sheet opens, from the address the player is on.
  const view = useMemo(
    () =>
      open
        ? buildShareView(
            cartridgeWithGenie(recipe, genie),
            window.location.href,
            // A genie-made game always shares as a full link, so the badge and the form arrive too.
            genie === null ? (seedIdFor?.(recipe) ?? null) : null,
          )
        : null,
    [open, recipe, genie, seedIdFor],
  );

  useEffect(() => {
    if (open) return;
    setNote(null);
    setQrFailed(false);
  }, [open]);

  // The confirmation fades after a moment. Closing the sheet clears the timer.
  useEffect(() => {
    if (note !== "copied") return;
    const timer = window.setTimeout(() => setNote(null), COPY_CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [note]);

  const link = view?.link ?? null;
  const canShare = typeof navigator.share === "function";

  const onCopy = async () => {
    if (link === null) return;
    const outcome = await copyLink(link, {
      writeText:
        typeof navigator.clipboard?.writeText === "function"
          ? (text) => navigator.clipboard.writeText(text)
          : null,
      selectAndCopy: () => {
        const area = areaRef.current;
        if (!area) return false;
        area.focus();
        area.select();
        return document.execCommand("copy");
      },
    });
    setNote(outcome);
  };

  const onShare = () => {
    if (link === null || view === null) return;
    void shareLink((data) => navigator.share(data), { title: view.title, url: link });
  };

  const line = view?.line ?? (qrFailed ? QR_TOO_LONG : null);

  return (
    <section
      id="share-modal"
      className={open ? "sheet open" : "sheet"}
      aria-label="Share"
      aria-hidden={!open}
      inert={!open}
    >
      <div className="sheet-head">
        <h2 className="sheet-title">Share</h2>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      {view === null ? null : (
        <>
          {link === null ? null : <p className="sheet-line">{SHARE_INTRO}</p>}
          {link === null ? null : <p className="sheet-name">{view.title}</p>}
          {link === null ? null : (
            <textarea
              ref={areaRef}
              className="share-link"
              readOnly
              rows={3}
              value={link}
              aria-label="Link"
              onFocus={(event) => event.currentTarget.select()}
            />
          )}
          {view.showQr && link !== null ? <QrCanvas link={link} onFailed={onQrFailed} /> : null}
          {link === null ? null : (
            <div className="sheet-row">
              <button type="button" onClick={() => void onCopy()}>
                Copy link
              </button>
              {canShare ? (
                <button type="button" onClick={onShare}>
                  Share
                </button>
              ) : null}
            </div>
          )}
          {line === null ? null : <p className="sheet-line">{line}</p>}
          <p className="sheet-line sheet-confirm" role="status" aria-live="polite">
            {note === "copied" ? COPIED : note === "failed" ? COPY_FAILED : ""}
          </p>
        </>
      )}
    </section>
  );
}
