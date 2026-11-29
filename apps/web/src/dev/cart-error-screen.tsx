// Text-only error screen for the dev cart route. Every message reaches the page through
// textContent, so a cartridge or a thrown error can never inject markup.
import { useEffect, useRef } from "react";

export type CartProblem =
  | { readonly kind: "unknown_slug" }
  | { readonly kind: "missing_cartridge" }
  | { readonly kind: "bad_initial" }
  | { readonly kind: "import_error"; readonly message: string };

export function describeCartProblem(
  problem: CartProblem,
  slug: string,
  known: readonly string[],
): string {
  const headline = (() => {
    switch (problem.kind) {
      case "unknown_slug":
        return `Cannot find cartridge "${slug}": no folder cartridges/${slug} with an index.ts.`;
      case "missing_cartridge":
        return `Cartridge "${slug}" is not valid: export "cartridge" is missing or is not a code cartridge.`;
      case "bad_initial":
        return `Cartridge "${slug}" is not valid: initial is not a function.`;
      case "import_error":
        return `Cartridge "${slug}" failed to load: ${problem.message}`;
    }
  })();
  const list =
    known.length === 0 ? "No cartridges are known yet." : `Known cartridges: ${known.join(", ")}.`;
  return `${headline} ${list}`;
}

export function CartErrorScreen({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.textContent = text;
  }, [text]);
  return (
    <div role="alert" style={{ padding: 12, color: "#fff", background: "#1b1b1b" }}>
      <p style={{ margin: "0 0 8px", fontWeight: "bold" }}>Cartridge problem</p>
      <p ref={ref} style={{ margin: 0, whiteSpace: "pre-wrap" }} />
    </div>
  );
}
