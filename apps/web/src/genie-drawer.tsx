// Spec: ai-edit-pipeline, task 1.8. Requirements 7.1, 7.2, 7.8 (design C9 "Drawer").
// The slide-up genie sheet: a wish box, a send button, six preset chips, and the genie's line.
// It only runs wishes through the runner and reports applied recipes. The app owns the host.
import type { ValidRecipe } from "@retrogenie/schema";
import { type FormEvent, useRef, useState } from "react";
import { canSend, type GenieReplyMeta, type WishOutcome, type WishRunner } from "./genie-client";
import { GenieReplyArea, type ReplyView as Reply, SendGlyph } from "./genie-drawer-parts";
import { shouldRestoreWish } from "./genie-drawer-state";
import { GenieBorderSwirl, GenieMascot, PixelIcon } from "./pixel-icon";

// Each chip sends its label as the wish, so every label must work offline (see genie-chips.test.ts).
export const PRESET_CHIPS = [
  "Haunted forest",
  "Double jump",
  "Low gravity",
  "Faster enemies",
  "More coins",
  "Spooky palette",
] as const;

// Compose mode starts a whole new game. The prefix tells the genie to compose, and it never
// matches an offline preset.
export const COMPOSE_PREFIX = "Make a brand new game: ";
export const COMPOSE_CHIPS = [
  "A ghost maze",
  "Catch falling candy",
  "Jump over lava",
  "Race a cat",
] as const;
const WISH_LENGTH_MAX = 280;
const COMPOSE_LENGTH_MAX = WISH_LENGTH_MAX - COMPOSE_PREFIX.length;

interface GenieDrawerProps {
  readonly open: boolean;
  readonly recipe: ValidRecipe;
  readonly mode?: "edit" | "compose";
  readonly runner: WishRunner;
  // What the next wish sends so the Director can rebuild the game. Absent: the old edit path.
  readonly genie?: GenieReplyMeta | undefined;
  readonly onApply: (recipe: ValidRecipe, outcome: Extract<WishOutcome, { changed: true }>) => void;
  readonly onClose: () => void;
}

export function GenieDrawer({
  open,
  recipe,
  mode = "edit",
  runner,
  genie,
  onApply,
  onClose,
}: GenieDrawerProps) {
  const compose = mode === "compose";
  const chips: readonly string[] = compose ? COMPOSE_CHIPS : PRESET_CHIPS;
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);
  // The wish that was sent, shown above the genie's line once the box is cleared.
  const [sent, setSent] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const send = async (typed: string) => {
    const wish = compose && typed.trim() !== "" ? COMPOSE_PREFIX + typed.trim() : typed;
    // The runner's own flag is set synchronously, so a second tap in the same tick is refused here too.
    if (!canSend(wish, runner.isPending())) return;
    // Clear the box at once so it is clear the wish left. A wish that never reached the genie goes
    // back in below.
    const typedWish = typed.trim();
    setSent(typedWish);
    setText("");
    setReply(null);
    setPending(true);
    let outcome: WishOutcome | null = null;
    try {
      outcome = await runner.run(wish, recipe, genie, compose ? "compose" : "edit");
      if (outcome === null) return;
      if (outcome.changed) onApply(outcome.recipe, outcome);
      setReply({ say: outcome.say, offer: outcome.changed ? undefined : outcome.offer });
    } finally {
      if (shouldRestoreWish(outcome)) setText((current) => (current === "" ? typedWish : current));
      setPending(false);
    }
  };
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send(text);
  };

  // iOS scrolls the page when the keyboard opens. The input's focus handler pins it back to the top.
  const sendable = canSend(text, pending);

  return (
    <>
      <div
        className={open ? "genie-backdrop open" : "genie-backdrop"}
        onClick={onClose}
        aria-hidden="true"
      />
      <section
        id="genie-drawer"
        className={open ? "genie-drawer open" : "genie-drawer"}
        aria-label="Genie"
        aria-hidden={!open}
        inert={!open}
      >
        <div className="genie-crest" aria-hidden="true">
          <span className="genie-crest-wing genie-crest-wing-left" />
          <GenieBorderSwirl side="left" />
          <div className="genie-crest-gap">
            <GenieMascot size={66} />
          </div>
          <GenieBorderSwirl side="right" />
          <span className="genie-crest-wing genie-crest-wing-right" />
        </div>
        <div className="genie-head">
          <h2 className="genie-title">{compose ? "MAKE A WISH" : "REMIX THIS GAME"}</h2>
          <button
            type="button"
            className="genie-close"
            aria-label="Close"
            title="Close"
            onClick={onClose}
          >
            <PixelIcon name="close" size={16} />
          </button>
        </div>
        <form className="genie-form" onSubmit={onSubmit}>
          <input
            ref={inputRef}
            className="genie-input"
            type="text"
            value={text}
            maxLength={compose ? COMPOSE_LENGTH_MAX : WISH_LENGTH_MAX}
            placeholder={compose ? "Describe your game..." : "Add a twist to this game..."}
            aria-label="Your wish"
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="send"
            onChange={(event) => setText(event.target.value)}
            onFocus={() => window.scrollTo(0, 0)}
          />
          <button
            type="submit"
            className="genie-send"
            aria-label="Send"
            title="Send"
            disabled={!sendable}
            aria-busy={pending}
          >
            <SendGlyph pending={pending} />
          </button>
        </form>
        <GenieReplyArea pending={pending} wish={sent} reply={reply} />
        <div className={pending ? "genie-chips pending" : "genie-chips"}>
          {chips.map((label) => (
            <button
              key={label}
              type="button"
              className="genie-chip"
              disabled={pending}
              onClick={() => {
                setText(label);
                inputRef.current?.focus();
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
