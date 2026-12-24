import type { TextStyle } from "react-native";
import type { Letters } from "../../../modules/documents";
import { stylesOf } from "./elements";

/** How words in a style of the design are set. */
export function lettersOf(style: TextStyle): Letters {
  return {
    family: String(style.fontFamily),
    size: Number(style.fontSize),
    weight: Number(style.fontWeight),
    line: Number(style.lineHeight),
    spacing: Number(style.letterSpacing ?? 0),
  };
}

/** The words a view draws, how they're set and where, or null when it draws none. */
export function wordsIn(
  view: HTMLElement,
): { words: string; letters: Letters; box: DOMRect } | null {
  const drawn = view.tagName === "RN:Paragraph" ? view : firstWords(view);
  if (!drawn) return null;
  return {
    words: drawn.textContent ?? "",
    letters: lettersOf(stylesOf(drawn) as TextStyle),
    box: drawn.getBoundingClientRect(),
  };
}

function firstWords(view: Element): HTMLElement | null {
  for (const child of view.children) {
    const words = child.tagName === "RN:Paragraph" ? (child as HTMLElement) : firstWords(child);
    if (words) return words;
  }
  return null;
}
