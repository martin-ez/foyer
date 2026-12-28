import type { CSSProperties } from "react";
import type { TextStyle } from "react-native";
import { overWords } from "./views";

/** How a field's place lies over the words the field changes, which are drawn under it: exactly where
 *  they are, in the same letters, with nothing to see of its own but the caret. */
export function fieldOver(words: TextStyle, caretColour: string): CSSProperties {
  return {
    ...(overWords() as CSSProperties),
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
  };
}

/** How a field fills its place, whose letters it takes. */
export const insideItsPlace = {
  position: "absolute",
  inset: "0",
  width: "100%",
  height: "100%",
  boxSizing: "border-box",
  margin: "0",
  padding: "0",
  border: "0",
  borderRadius: "0",
  outline: "0",
  resize: "none",
  overflow: "hidden",
  background: "transparent",
  color: "inherit",
  caretColor: "inherit",
  font: "inherit",
  letterSpacing: "inherit",
  whiteSpace: "inherit",
  overflowWrap: "inherit",
  touchAction: "pan-y",
  userSelect: "text",
  webkitUserSelect: "text",
} satisfies Partial<CSSStyleDeclaration>;
