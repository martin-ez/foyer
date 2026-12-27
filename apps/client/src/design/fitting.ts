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
const beforeDots = /[\s…,;:.]+$/u;
const endsInWord = /[-–—\u200b]$/u;
const halves = 2;
const partOfPoint = 1;

/** How much room the widest word of `words` needs, set as `set` says, in whole points. A line can
 *  break after a word's hyphens, and between letters that are words by themselves. */
export function widestWord(words: string, set: TextStyle): number {
  return (
    Math.ceil(Math.max(0, ...partsOf(words).map((part) => widthIn(part.trim(), set)))) + partOfPoint
  );
}

/** How much room `words` need to stay on one line, set as `set` says, in whole points. */
export function wholeLine(words: string, set: TextStyle): number {
  return Math.ceil(widthIn(words, set)) + partOfPoint;
}

/** `set` in letters of `size`, on lines as much closer together. */
export function inSize(set: TextStyle, size: number): TextStyle {
  const share = size / Number(set.fontSize);
  return {
    ...set,
    fontSize: size,
    lineHeight: Number(set.lineHeight) * share,
    ...(set.letterSpacing ? { letterSpacing: Number(set.letterSpacing) * share } : {}),
  };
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
        if (part.trim() && widthIn(part, set) > within) return whole + cut(part, set, within);
        whole += part;
      }
      return whole;
    })
    .join("");
}

/** `words` as they break into lines in `room`, set as `set` says, with the spaces between them. */
export function linesIn(words: string, set: TextStyle, room: number): string[] {
  if (widthIn(words, set) <= room) return [words];
  const lines: string[] = [];
  let line = "";
  for (const part of partsOf(words)) {
    if (line && part.trim() && widthIn(`${line}${part}`.trimEnd(), set) > room) {
      lines.push(line);
      line = "";
    }
    line += part;
  }
  return [...lines, line];
}

/** `words` cut short after a whole word, to end in "…", when they take more than `most` lines in
 *  `room`, set as `set` says. Only a first word that leaves the dots no room is cut itself. */
export function cutToLines(words: string, set: TextStyle, room: number, most: number): string {
  const lines = linesIn(words, set, room);
  if (lines.length <= most) return words;
  const parts = partsOf(lines.slice(0, most).join(""));
  for (let count = parts.length; count > 0; count--) {
    const kept = parts.slice(0, count).join("").replace(beforeDots, "");
    if (kept && !endsInWord.test(kept) && fitsOn(most, `${kept}…`, set, room)) return `${kept}…`;
  }
  return cut((parts[0] ?? "").replace(endsInWord, ""), set, room);
}

function fitsOn(most: number, words: string, set: TextStyle, room: number): boolean {
  const lines = linesIn(words, set, room);
  return lines.length <= most && widthIn(lines.at(-1) ?? "", set) <= room;
}

function partsOf(words: string): string[] {
  return words.split(spaces).flatMap((word) => word.split(breaks));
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
