// Spec: ai-edit-pipeline, task 1.8. Requirements 7.1, 7.2, 7.8 (design C9 "Drawer").
// The slide-up genie sheet: a wish box, a send button, six preset chips, and the genie's line.
// It only runs wishes through the runner and reports applied recipes. The app owns the host.
import type { ValidRecipe } from "@retrogenie/schema";
import { type FormEvent, useState } from "react";
import { canSend, type WishRunner } from "./genie-client";

// Each chip sends its label as the wish, so every label must work offline (see genie-chips.test.ts).
export const PRESET_CHIPS = [
  "Haunted forest",
  "Double jump",
  "Low gravity",
  "Faster enemies",
  "More coins",
  "Spooky palette",
] as const;

const WISH_LENGTH_MAX = 280;
const SUMMONING_LINE = "Summoning…";

interface GenieDrawerProps {
  readonly open: boolean;
  readonly recipe: ValidRecipe;
  readonly runner: WishRunner;
  readonly onApply: (recipe: ValidRecipe) => void;
  readonly onClose: () => void;
}

interface Reply {
  readonly say: string;
  readonly offer?: string | undefined;
}

export function GenieDrawer({ open, recipe, runner, onApply, onClose }: GenieDrawerProps) {
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);

  const send = async (wish: string) => {
    // The runner's own flag is set synchronously, so a second tap in the same tick is refused here too.
    if (!canSend(wish, runner.isPending())) return;
    setPending(true);
    try {
      const outcome = await runner.run(wish, recipe);
      if (outcome === null) return;
      if (outcome.changed) onApply(outcome.recipe);
      setReply({ say: outcome.say, offer: outcome.changed ? undefined : outcome.offer });
    } finally {
      setPending(false);
    }
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void send(text);
  };

  // iOS scrolls the page when the keyboard opens. The input's focus handler pins it back to the top.
  const sendable = canSend(text, pending);
  const lineText = pending ? SUMMONING_LINE : (reply?.say ?? "");

  return (
    <section
      id="genie-drawer"
      className={open ? "genie-drawer open" : "genie-drawer"}
      aria-label="Genie"
      aria-hidden={!open}
      inert={!open}
    >
      <div className="genie-head">
        <h2 className="genie-title">Genie</h2>
        <button type="button" className="genie-close" onClick={onClose}>
          Close
        </button>
      </div>
      <form className="genie-form" onSubmit={onSubmit}>
        <input
          className="genie-input"
          type="text"
          value={text}
          maxLength={WISH_LENGTH_MAX}
          placeholder="Make a wish"
          aria-label="Your wish"
          autoComplete="off"
          autoCapitalize="sentences"
          enterKeyHint="send"
          onChange={(event) => setText(event.target.value)}
          onFocus={() => window.scrollTo(0, 0)}
        />
        <button type="submit" className="genie-send" disabled={!sendable}>
          Send
        </button>
      </form>
      <div className="genie-chips">
        {PRESET_CHIPS.map((label) => (
          <button key={label} type="button" className="genie-chip" onClick={() => void send(label)}>
            {label}
          </button>
        ))}
      </div>
      <div className="genie-reply">
        <p className="genie-line" role="status" aria-live="polite">
          {lineText}
        </p>
        {reply?.offer && !pending ? <p className="genie-offer">{reply.offer}</p> : null}
      </div>
    </section>
  );
}
