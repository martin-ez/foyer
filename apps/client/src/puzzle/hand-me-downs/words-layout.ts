import {
  type Handed,
  type HandMeDowns,
  handsOnTo,
  type LetterOf,
  lettersBeside,
  lettersOn,
  type WordBoard,
} from "@foyer/shared";
import type { Room } from "../game";

/** A point of the board, from its top left corner. */
export type Point = { x: number; y: number };

/** Where a word's letters lie, one after another from its middle, and how wide each is. */
export type WordLay = { x: number; y: number; width: number; letter: number };

/** Where the words of a board lie, how tall a letter is with what's around it, and the outline of
 *  the arrows between them. */
export type WordsLayout = {
  width: number;
  height: number;
  letter: number;
  words: readonly WordLay[];
  arrows: string;
};

const aroundRing = { above: 24, beside: 14 };
const betweenSides = 10;
const fewestLetters = 6;
const fewestBesideAnother = 5;
const aroundLetters = 0.14;

/** Lays out the words of a board as large as there's room for, with letters up to `most` tall.
 *  `lengths` gives the most letters each word gets, the ones handed to it among them. */
export function layWords(
  { rows, arrows }: WordBoard,
  lengths: readonly number[],
  room: Room,
  most: number,
): WordsLayout {
  const isRing = arrows.some(({ from, to }) => from === lengths.length - 1 && to === 0);
  const isForked = rows.some((row) => row.length > 1);
  const above = isRing ? aroundRing.above : 0;
  const rowsOf = (letter: number) => {
    const height = letter + 2 * Math.round(letter * aroundLetters);
    const between = isForked ? 34 : letter < 44 ? 22 : 26;
    const whole = 2 * above + rows.length * height + (rows.length - 1) * between;
    return { height, between, whole };
  };
  let letter = Math.floor(Math.min(most, (room.width - 34) / 6.4));
  while (letter > 1 && rowsOf(letter).whole > room.height) letter -= 1;
  const { height, between, whole } = rowsOf(letter);
  const words: WordLay[] = [];
  for (const [index, row] of rows.entries()) {
    const y = above + index * (height + between) + height / 2;
    const beside = isRing ? aroundRing.beside : 0;
    const width = row.length > 1 ? (room.width - betweenSides) / 2 : room.width - 2 * beside;
    const [fewest, apart] = row.length > 1 ? [fewestBesideAnother, 3] : [fewestLetters, 4];
    for (const [place, word] of row.entries()) {
      const count = Math.max(fewest, lengths[word] ?? 0);
      words[word] = {
        x: beside + place * (width + betweenSides) + width / 2,
        y,
        width,
        letter: Math.min(letter, (width - 14) / count - apart),
      };
    }
  }
  const at = (word: number) => words[word] as WordLay;
  const outlines = arrows.map(({ from, to }) =>
    from === words.length - 1 && to === 0
      ? aroundTo(at(from), at(to), height, room.width)
      : arrowBetween(at(from), at(to), height),
  );
  return { width: room.width, height: whole, letter, words, arrows: outlines.join("") };
}

/** The most letters each word of a puzzle gets, the ones handed to it among them. */
export function lengthsOf({ words }: HandMeDowns, { arrows }: WordBoard): number[] {
  return words.map((word, index) => word.length + arrows.filter(({ to }) => to === index).length);
}

/** How far the middles of two letters beside each other are in a word. */
export function stepIn({ letter }: WordLay): number {
  return letter + (letter > 36 ? 4 : 3);
}

/** The middle of the letter at `place` in a word that has `count` of them. */
export function middleOfLetter(lay: WordLay, place: number, count: number): Point {
  return { x: lay.x + (place - (count - 1) / 2) * stepIn(lay), y: lay.y };
}

/** The letter at a point of the board, or null beside them all. */
export function letterAt(
  { words, letter: tall }: WordsLayout,
  letters: readonly (readonly LetterOf[])[],
  { x, y }: Point,
): LetterOf | null {
  for (const [word, lay] of words.entries()) {
    const held = letters[word] ?? [];
    const place = Math.round((x - middleOfLetter(lay, 0, held.length).x) / stepIn(lay));
    if (Math.abs(y - lay.y) <= tall / 2 && held[place]) return held[place];
  }
  return null;
}

/** Which word a letter goes to, and its place there. */
export type GoesTo = { to: number; place: number };

/** Where a letter goes when it's let go of at a point: to the nearest of the words its own hands
 *  letters on to, or null when its own is nearer. */
export function goesFrom(
  puzzle: HandMeDowns,
  handed: Handed,
  layout: WordsLayout,
  letter: LetterOf,
  at: Point,
): GoesTo | null {
  const far = (word: number) => {
    const { x, y, width } = layout.words[word] as WordLay;
    return Math.hypot(Math.max(Math.abs(at.x - x) - width / 2, 0), at.y - y);
  };
  const [to = letter.word] = [letter.word, ...handsOnTo(puzzle, letter.word)].sort(
    (one, other) => far(one) - far(other),
  );
  if (to === letter.word) return null;
  return { to, place: placeUnder(puzzle, handed, layout, letter, to, at.x) };
}

/** Where a letter goes from its own word when it's tapped: to the nearest of those its word hands
 *  letters on to, across the board, and first to one with no letter from it yet. */
export function goesOnTo(
  puzzle: HandMeDowns,
  handed: Handed,
  layout: WordsLayout,
  letter: LetterOf,
): GoesTo | null {
  const letters = lettersOn(puzzle, handed);
  const own = letters[letter.word] ?? [];
  const from = own.findIndex((one) => one.letter === letter.letter && one.word === letter.word);
  const { x } = middleOfLetter(layout.words[letter.word] as WordLay, from, own.length);
  const isTaken = (word: number) => letters[word]?.some((one) => one.word === letter.word) ?? false;
  const far = (word: number) => Math.abs((layout.words[word] as WordLay).x - x);
  const [to] = handsOnTo(puzzle, letter.word).sort(
    (one, other) => Number(isTaken(one)) - Number(isTaken(other)) || far(one) - far(other),
  );
  if (from < 0 || to === undefined) return null;
  return { to, place: placeUnder(puzzle, handed, layout, letter, to, x) };
}

function placeUnder(
  puzzle: HandMeDowns,
  handed: Handed,
  layout: WordsLayout,
  letter: LetterOf,
  to: number,
  x: number,
): number {
  const beside = lettersBeside(puzzle, handed, letter, to);
  const lay = layout.words[to] as WordLay;
  const isLeft = (place: number) => middleOfLetter(lay, place, beside.length).x <= x;
  return beside.filter((_, place) => isLeft(place)).length;
}

const tip = "m-4.500-4.500 4.500 4.500 4.500-4.500";

function arrowBetween(from: WordLay, to: WordLay, height: number): string {
  if (from.x === to.x) {
    const middle = (from.y + to.y) / 2;
    return from.y > to.y
      ? `M${from.x} ${middle + 5.5}v-11m-4.500 4.500 4.500-4.500 4.500 4.500`
      : `M${from.x} ${middle - 5.5}v11${tip}`;
  }
  const by = to.x < from.x ? -6 : 6;
  const start = `M${from.x} ${from.y + height / 2 + 4}`;
  return `${start}v7q0 6 ${by} 6H${to.x - by}q${by} 0 ${by} 6v7${tip}`;
}

function aroundTo(from: WordLay, to: WordLay, height: number, width: number): string {
  const edge = width - 3;
  const start = `M${from.x} ${from.y + height / 2 + 4}`;
  const up = `v9q0 6 6 6H${edge - 8}q8 0 8-8V11q0-8-8-8`;
  return `${start}${up}H${to.x + 6}q-6 0-6 6v10${tip}`;
}
