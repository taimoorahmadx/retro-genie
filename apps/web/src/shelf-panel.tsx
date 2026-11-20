// Spec: cartridge-format, task 1.8. Requirements 4.1 to 4.5, 4.10, 4.11, 4.13 (design C8, "Web integration").
// The shelf sheet: Save this game, then one row per cartridge with Play and Remove.
// Remove needs a second tap ("Really?"). Titles are React text only.
import type { Cartridge, CartridgeId } from "@retrogenie/cartridge";
import type { ValidRecipe } from "@retrogenie/schema";
import { useEffect, useState } from "react";
import {
  SHELF_DAMAGED,
  SHELF_EMPTY,
  SHELF_KEEP_LINE,
  SHELF_LINES,
  SHELF_SAVED,
} from "./cartridge-lines";
import {
  listShelf,
  removeFromShelf,
  SHELF_MAX_ENTRIES,
  type ShelfStorage,
  saveToShelf,
} from "./shelf";

interface ShelfPanelProps {
  readonly open: boolean;
  readonly storage: ShelfStorage;
  readonly recipe: ValidRecipe;
  readonly onPlay: (cartridge: Cartridge<ValidRecipe>) => void;
  readonly onClose: () => void;
}

export function ShelfPanel({ open, storage, recipe, onPlay, onClose }: ShelfPanelProps) {
  const [listing, setListing] = useState<ReturnType<typeof listShelf>>({
    entries: [],
    error: null,
  });
  const [line, setLine] = useState<string | null>(null);
  const [armed, setArmed] = useState<CartridgeId | null>(null);

  const refresh = () => setListing(listShelf(storage));

  // Each opening reads the shelf again and starts clean.
  useEffect(() => {
    if (!open) return;
    setListing(listShelf(storage));
    setLine(null);
    setArmed(null);
  }, [open, storage]);

  const onSave = () => {
    const saved = saveToShelf(storage, { recipe });
    setLine(saved.ok ? SHELF_SAVED : SHELF_LINES[saved.error]);
    refresh();
  };

  const onRemove = (id: CartridgeId) => {
    if (armed !== id) {
      setArmed(id);
      return;
    }
    setArmed(null);
    const removed = removeFromShelf(storage, id);
    if (!removed.ok) setLine(SHELF_LINES[removed.error]);
    refresh();
  };

  const full = listing.entries.length >= SHELF_MAX_ENTRIES;
  const status =
    line ??
    (listing.error !== null ? SHELF_LINES[listing.error] : full ? SHELF_LINES.shelf_full : null);

  return (
    <section
      id="shelf-panel"
      className={open ? "sheet open" : "sheet"}
      aria-label="Shelf"
      aria-hidden={!open}
      inert={!open}
    >
      <div className="sheet-head">
        <h2 className="sheet-title">Shelf</h2>
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="sheet-row">
        <button type="button" onClick={onSave}>
          Save this game
        </button>
      </div>
      <p className="sheet-line" role="status" aria-live="polite">
        {status ?? ""}
      </p>
      {listing.entries.length === 0 && listing.error === null ? (
        <p className="sheet-line">{SHELF_EMPTY}</p>
      ) : (
        <ul className="shelf-list">
          {listing.entries.map((entry) => (
            <li key={entry.id} className="shelf-item">
              <span className="shelf-name">{entry.ok ? entry.title : SHELF_DAMAGED}</span>
              {entry.ok ? (
                <button type="button" onClick={() => onPlay(entry.cartridge)}>
                  Play
                </button>
              ) : null}
              <button type="button" onClick={() => onRemove(entry.id)}>
                {armed === entry.id ? "Really?" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="sheet-line sheet-keep">{SHELF_KEEP_LINE}</p>
    </section>
  );
}
