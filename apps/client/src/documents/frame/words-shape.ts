import type { TextStyle } from "react-native";
import { widthsOfLines } from "../../../modules/documents";
import { stylesOf } from "../ipad/elements";

/** How words are set: how large, how tall their lines are, how wide each line is and the widest. */
export type WordsShape = { size: number; lineHeight: number; width: number; lines: number[] };

const partOfPoint = 1;

/** The shape of the words of `name` as they lie on the page. */
export function wordsIn(name: HTMLElement): WordsShape {
  const words = name.firstElementChild ?? name;
  const styles: TextStyle = { ...stylesOf(name), ...stylesOf(words) };
  const { fontFamily = "", fontSize: size = 0, fontWeight, letterSpacing: spacing = 0 } = styles;
  const set = { family: String(fontFamily), size, weight: Number(fontWeight), spacing };
  const lines = widthsOfLines(words.textContent ?? "", set, name.offsetWidth + partOfPoint);
  const lineHeight = Number(styles.lineHeight ?? size);
  return { size, lineHeight, width: Math.max(1, ...lines), lines };
}
