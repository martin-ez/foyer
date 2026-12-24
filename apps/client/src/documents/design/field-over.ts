import type { CSSProperties } from "react";
import type { TextStyle } from "react-native";
import { overWords } from "./views";

/** How a field lies over the words it changes, which are drawn under it: exactly where they are, in
 *  the same letters, with nothing to see of its own but the caret. */
export function fieldOver(words: TextStyle, caretColour: string): CSSProperties {
  return {
    ...(overWords() as CSSProperties),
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
