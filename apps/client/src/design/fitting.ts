import type { TextStyle } from "react-native";
import { widthOf } from "./measure";
import { leastName } from "./tokens";

/** How a name is set where its widest word has too little room: in letters of `size`, and cut short
 *  `within` so many points when the word is wider than that even so. */
export type Fit = { size: number; within: number | null };

const ideographs = "\\u2e80-\\u9fff\\uac00-\\ud7af\\uff00-\\uffef";
const closing = "\\p{Pe}\\p{Pf}\"'.,:;!?…";
const breaks = new RegExp(
  `(?<=[-–—?…\\u200b${ideographs}])(?![${closing}])|(?=[${ideographs}])`,
  "u",
);
const closesAround = /[\p{Pe}”»"]+$/u;
const spaces = /(\s+)/;
const halves = 2;
const partOfPoint = 1;

/** How much room the widest word of `words` needs, set as `set` says, in whole points. A line can
 *  break after a word's hyphens, and between letters that are words by themselves. */
export function widestWord(words: string, set: TextStyle): number {
  const parts = words.split(spaces).flatMap((word) => word.split(breaks));
  return Math.ceil(Math.max(0, ...parts.map((part) => widthIn(part.trim(), set)))) + partOfPoint;
}

/** How much room `words` need to stay on one line, set as `set` says, in whole points. */
export function wholeLine(words: string, set: TextStyle): number {
  return Math.ceil(widthIn(words, set)) + partOfPoint;
}

/** How a name whose widest word needs `widest` points, in letters of `size`, fits in `room`, or null
 *  when it does as it is. */
export function fitOf(widest: number, size: number, room: number): Fit | null {
  if (room <= 0 || widest <= room) return null;
  const least = Math.min(size, leastName);
  const fits = Math.floor(((size * room) / widest) * halves) / halves;
  return fits < least ? { size: least, within: room - partOfPoint } : { size: fits, within: null };
}

/** `words` with each one that's wider than `within`, set as `set` says, cut short to end in "…"
 *  and what closes around it, such as a quote. */
export function cutToFit(words: string, set: TextStyle, within: number): string {
  return words
    .split(spaces)
    .map((word) => {
      let whole = "";
      for (const part of word.split(breaks)) {
        if (widthIn(part, set) > within) return whole + cut(part, set, within);
        whole += part;
      }
      return whole;
    })
    .join("");
}

function cut(word: string, set: TextStyle, within: number): string {
  const end = `…${closesAround.exec(word)?.[0] ?? ""}`;
  let kept = "";
  for (const letter of word) {
    if (widthIn(`${kept}${letter}${end}`, set) > within) break;
    kept += letter;
  }
  return `${kept}${end}`;
}

/** How wide `words` are on one line, set as `set` says. */
export function widthIn(words: string, set: TextStyle): number {
  const { fontFamily, fontSize, fontWeight, letterSpacing } = set;
  const width = widthOf(words, {
    family: String(fontFamily),
    size: Number(fontSize),
    weight: Number(fontWeight),
  });
  return width + Number(letterSpacing ?? 0) * words.length;
}
