import type { TextKind } from "./tokens";
import { lines } from "./tokens";

/** The caret of someone else who's writing, in the colour of their pen, among words of a kind. It
 *  takes no room. */
export function CaretOfOther({ colour }: { colour: string; kind: TextKind }) {
  return (
    <span
      aria-hidden
      style={{
        display: "inline-block",
        verticalAlign: "text-bottom",
        width: lines.caret,
        height: "1.2em",
        marginRight: -lines.caret,
        background: colour,
      }}
    />
  );
}
