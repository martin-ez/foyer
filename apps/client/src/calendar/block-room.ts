import type { TextStyle } from "react-native";
import {
  cutToFit,
  cutToLines,
  fitOf,
  inSize,
  linesIn,
  widestWord,
  widthIn,
} from "../design/fitting";

/** What a block at an hour has to show, and its room for it from top to bottom, in points. */
export type InBlock = {
  name: string;
  hours: string;
  /** How its name and its hours are set. */
  set: { name: TextStyle; hours: TextStyle };
  /** How tall it is within its edges, or null while it grows with a name someone types. */
  tall: number | null;
  /** The usual space above what it shows. */
  above: number;
  /** Whether its hours go beside a name that leaves them room, with `between` them. */
  isShort: boolean;
  between: number;
  /** How tall the mark in front of its name is, or 0 without one. */
  mark: number;
  /** The most lines its name takes, however tall it is. */
  most: number;
};

/** What a block shows of its name and its hours, and where. */
export type ShownInBlock = {
  name: string;
  /** The size of its name's letters. */
  size: number;
  /** How many lines there are for its name, or null while it grows with it. */
  most: number | null;
  /** How much lower its name starts, for smaller letters to be in the middle of a usual line. */
  lower: number;
  above: number;
  hasHours: boolean;
};

const underLetters = 0.05;
const halves = 2;

/** What a block shows on whole lines when its name has `room` across: a name with more lines is cut
 *  short, and hours without a line of their own, or room beside the name, are left out. */
export function shownInBlock(block: InBlock, room: number): ShownInBlock {
  const { name, hours, set, tall, isShort } = block;
  const usual = Number(set.name.fontSize);
  const fit = fitOf(widestWord(name, set.name), usual, room);
  const own = fit ? inSize(set.name, fit.size) : set.name;
  const [line, hoursLine] = [Number(own.lineHeight), Number(set.hours.lineHeight)];
  const lower = (Number(set.name.lineHeight) - line) / 2;
  const size = fit?.size ?? usual;
  if (tall === null) return { name, size, most: null, lower, above: block.above, hasHours: true };

  const down = isShort ? tall : tall - 2 * block.above;
  const most = Math.min(block.most, Math.max(1, wholeLines(down - lower, line)));
  const within = fit?.within ?? null;
  const words = within === null ? name : cutToFit(name, own, within);
  const shown = cutToLines(words, own, room, most);
  const lines = linesIn(shown, own, room).length;
  const named = Math.max(block.mark, lower + lines * line);
  const across = drawnWide(shown, own) + block.between + drawnWide(hours, set.hours);
  const isBeside = isShort && lines === 1 && across <= room;
  const isBelow = !isBeside && wholeLines(down - named, hoursLine) > 0;
  const taken = isBelow ? named + hoursLine : named;
  const above = isShort ? Math.min(block.above, Math.max(0, tall - taken)) : block.above;
  return { name: shown, size, most, lower, above, hasHours: isBeside || isBelow };
}

function wholeLines(tall: number, line: number): number {
  return Math.floor(tall / line + underLetters);
}

function drawnWide(words: string, set: TextStyle): number {
  return Math.ceil(widthIn(words, set) * halves) / halves;
}
