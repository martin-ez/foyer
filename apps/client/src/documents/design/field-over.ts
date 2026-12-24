import type { CSSProperties } from "react";
import type { TextStyle } from "react-native";

const sidesOnApple = 3;

/** How a field lies over the words it changes, which are drawn under it: exactly where they are, in
 *  the same letters, with nothing to see of its own but the caret. */
export function fieldOver(words: TextStyle, caretColour: string): CSSProperties {
  const sides = paddedOnApple() ? -sidesOnApple : 0;
  return {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: sides,
    right: sides,
    width: `calc(100% + ${-2 * sides}px)`,
    height: "100%",
    boxSizing: "border-box",
    margin: 0,
    padding: 0,
    border: 0,
    borderRadius: 0,
    outline: 0,
    resize: "none",
    overflow: "hidden",
    background: "transparent",
    color: "transparent",
    caretColor: caretColour,
    fontFamily: words.fontFamily as string,
    fontSize: `${words.fontSize}px`,
    lineHeight: `${words.lineHeight}px`,
    fontWeight: words.fontWeight as CSSProperties["fontWeight"],
    fontVariantNumeric: "lining-nums",
    letterSpacing: words.letterSpacing === undefined ? "normal" : `${words.letterSpacing}px`,
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
    touchAction: "pan-y",
    userSelect: "text",
    WebkitUserSelect: "text",
  };
}

function paddedOnApple(): boolean {
  return CSS.supports("-webkit-touch-callout", "none");
}
