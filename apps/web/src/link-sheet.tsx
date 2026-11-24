// Spec: cartridge-format, task 1.8. Requirements 3.9, 3.10, 4.6 to 4.9, 4.11 (design C9, "Web integration").
// The preview of an opened link (Play, Save to shelf, Close) and the one-line failure note (Close).
// Close drops the held cartridge and boots nothing. Titles are React text only.
import { useEffect, useState } from "react";
import { SHELF_LINES, SHELF_SAVED } from "./cartridge-lines";
import { GenieBadge } from "./genie-badge";
import type { OpenLinkState } from "./open-link";
import { type ShelfStorage, saveToShelf } from "./shelf";

interface LinkSheetProps {
  readonly state: OpenLinkState;
  readonly storage: ShelfStorage;
  readonly onPlay: () => void;
  readonly onClose: () => void;
}

export function LinkSheet({ state, storage, onPlay, onClose }: LinkSheetProps) {
  const [line, setLine] = useState<string | null>(null);

  // A new preview starts without the last one's save result.
  const previewId = state.kind === "preview" ? state.id : null;
  useEffect(() => {
    if (previewId !== null) setLine(null);
  }, [previewId]);

  if (state.kind === "idle") return null;

  if (state.kind === "failed") {
    return (
      <div className="link-note" role="alert">
        <p className="link-line">{state.line}</p>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    );
  }

  const { cartridge } = state;
  const onSave = () => {
    // The whole decoded cartridge goes on the shelf, lineage included (R4.12).
    const saved = saveToShelf(storage, cartridge);
    setLine(saved.ok ? SHELF_SAVED : SHELF_LINES[saved.error]);
  };

  return (
    <section className="sheet open" aria-label="A cartridge for you">
      <h2 className="sheet-title">{cartridge.recipe.title}</h2>
      <GenieBadge genie={cartridge.genie} />
      <div className="sheet-row">
        <button type="button" onClick={onPlay}>
          Play
        </button>
        <button type="button" onClick={onSave}>
          Save to shelf
        </button>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <p className="sheet-line" role="status" aria-live="polite">
        {line ?? ""}
      </p>
    </section>
  );
}
