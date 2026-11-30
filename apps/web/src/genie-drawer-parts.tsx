import { PixelIcon } from "./pixel-icon";

export interface ReplyView {
  readonly say: string;
  readonly offer?: string | undefined;
}

// The echo, the summoning line, and the genie's answer. The area scrolls on its own, so a long
// reply never pushes the drawer off the screen. Text is rendered as text, never as markup.
export function GenieReplyArea({
  pending,
  wish,
  reply,
}: {
  readonly pending: boolean;
  readonly wish: string | null;
  readonly reply: ReplyView | null;
}) {
  if (!pending && reply === null && wish === null) return null;
  return (
    <div className="genie-reply">
      {wish === null ? null : <p className="genie-echo">You wished: “{wish}”</p>}
      {pending ? (
        <p className="genie-line pending" role="status" aria-live="polite">
          Summoning
          <span className="genie-dots" aria-hidden="true">
            <span>.</span>
            <span>.</span>
            <span>.</span>
          </span>
        </p>
      ) : reply === null ? null : (
        <p className="genie-line" role="status" aria-live="polite">
          {reply.say}
        </p>
      )}
      {reply?.offer && !pending ? <p className="genie-offer">{reply.offer}</p> : null}
    </div>
  );
}

// The arrow, or a small pixel spinner while the wish is out.
export function SendGlyph({ pending }: { readonly pending: boolean }) {
  return pending ? (
    <span className="genie-spinner" aria-hidden="true" />
  ) : (
    <PixelIcon name="send" size={16} />
  );
}
