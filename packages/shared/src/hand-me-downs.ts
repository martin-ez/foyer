const boards = {
  "line of three": {
    rows: [[0], [1], [2]],
    arrows: [arrow(0, 1), arrow(1, 2)],
  },
  "line of four": {
    rows: [[0], [1], [2], [3]],
    arrows: [arrow(0, 1), arrow(1, 2), arrow(2, 3)],
  },
  "line of five": {
    rows: [[0], [1], [2], [3], [4]],
    arrows: [arrow(0, 1), arrow(1, 2), arrow(2, 3), arrow(3, 4)],
  },
  "ring of three": {
    rows: [[0], [1], [2]],
    arrows: [arrow(0, 1), arrow(1, 2), arrow(2, 0)],
  },
  "ring of four": {
    rows: [[0], [1], [2], [3]],
    arrows: [arrow(0, 1), arrow(1, 2), arrow(2, 3), arrow(3, 0)],
  },
  "ring of five": {
    rows: [[0], [1], [2], [3], [4]],
    arrows: [arrow(0, 1), arrow(1, 2), arrow(2, 3), arrow(3, 4), arrow(4, 0)],
  },
  diamond: {
    rows: [[0], [1, 2], [3]],
    arrows: [arrow(0, 1), arrow(0, 2), arrow(1, 3), arrow(2, 3)],
  },
  "family tree": {
    rows: [[0], [1, 2], [3, 4]],
    arrows: [arrow(0, 1), arrow(0, 2), arrow(1, 3), arrow(2, 4)],
  },
  "two families joining": {
    rows: [[0, 1], [2, 3], [4]],
    arrows: [arrow(0, 2), arrow(1, 3), arrow(2, 4), arrow(3, 4)],
  },
  "meeting in the middle": {
    rows: [[0], [1], [2], [3], [4]],
    arrows: [arrow(0, 1), arrow(1, 2), arrow(4, 3), arrow(3, 2)],
  },
  "out from the middle": {
    rows: [[0], [1], [2], [3], [4]],
    arrows: [arrow(2, 1), arrow(1, 0), arrow(2, 3), arrow(3, 4)],
  },
} satisfies Record<string, WordBoard>;

/** The name of a board of Hand-me-downs. No day has the line of three, which only shows how to play. */
export type WordBoardName = keyof typeof boards;

/** How the words of a board, numbered from 0, are arranged in rows from the top, and which hands a
 *  letter on to which. What's kept of a solved board follows the order of its arrows, so that never
 *  changes. */
export type WordBoard = { rows: readonly (readonly number[])[]; arrows: readonly Arrow[] };

/** An arrow from one word to another. */
export type Arrow = { from: number; to: number };

/** The languages that puzzles of words are in. */
export type PuzzleLanguage = "en" | "es";

/** Words that each hand a letter on, along the arrows of a board, to become new ones. */
export type HandMeDowns = {
  board: WordBoardName;
  language: PuzzleLanguage;
  words: readonly string[];
  /** Every real word that each of them can become, whether or not the others can then too. */
  becomes: readonly (readonly string[])[];
};

/** A letter, as the word it's from and its place there at the start, both from 0. */
export type LetterOf = { word: number; letter: number };

/** What each arrow of a board carries, in the order of its arrows: which letter of its word, and
 *  where that is among the letters of the other one now, or null while it carries none. */
export type Handed = readonly ({ letter: number; place: number } | null)[];

/** Which letters a solved board handed on, and where each ended up, as a digit for each arrow. */
export type HandedDown = { letters: string; places: string };

/** The words and the arrows of a board. */
export function wordBoard(name: WordBoardName): WordBoard {
  return boards[name];
}

/** The words that the arrows of a word point at. */
export function handsOnTo({ board }: HandMeDowns, word: number): number[] {
  return boards[board].arrows.filter(({ from }) => from === word).map(({ to }) => to);
}

/** The board of a puzzle before any letter was handed on. */
export function nothingHanded({ board }: HandMeDowns): Handed {
  return boards[board].arrows.map(() => null);
}

/** The letters that each word of a puzzle has now, in their order. */
export function lettersOn({ board, words }: HandMeDowns, handed: Handed): LetterOf[][] {
  const carried = boards[board].arrows.flatMap(({ from, to }, index) => {
    const carries = handed[index];
    return carries ? [{ from, to, ...carries }] : [];
  });
  return words.map((letters, word) => {
    const own = [...letters].map((_, letter) => ({ word, letter }));
    const left = own.filter(
      ({ letter }) => !carried.some((one) => one.from === word && one.letter === letter),
    );
    const come = carried
      .filter(({ to }) => to === word)
      .sort((one, other) => one.place - other.place);
    for (const { from, letter, place } of come) left.splice(place, 0, { word: from, letter });
    return left;
  });
}

/** The letters of a word that another can be handed in among: those it has now, but that one, and
 *  but one from the same word, which goes home then. */
export function lettersBeside(
  puzzle: HandMeDowns,
  handed: Handed,
  { word }: LetterOf,
  to: number,
): LetterOf[] {
  return (lettersOn(puzzle, handed)[to] ?? []).filter((other) => other.word !== word);
}

/** The board once a letter was handed on to another word, at `place` among those `lettersBeside`
 *  gives. One that the same arrow carried goes home. */
export function handOn(
  puzzle: HandMeDowns,
  handed: Handed,
  letter: LetterOf,
  to: number,
  place: number,
): Handed {
  if (!handsOnTo(puzzle, letter.word).includes(to)) return handed;
  const letters = lettersOn(puzzle, handed);
  const before = letters[to]?.find(({ word }) => word === letter.word);
  if (before && !isSameLetter(before, letter)) putHome(letters, before);
  takeOut(letters, letter);
  letters[to]?.splice(place, 0, letter);
  return carriedBy(puzzle, letters);
}

/** The board once a letter is back in its own word, where it was among the letters still there. */
export function takeHome(puzzle: HandMeDowns, handed: Handed, letter: LetterOf): Handed {
  const letters = lettersOn(puzzle, handed);
  if (letters[letter.word]?.some((one) => isSameLetter(one, letter))) return handed;
  putHome(letters, letter);
  return carriedBy(puzzle, letters);
}

/** The board once a letter that was handed on is one place further to the right in its new word, or
 *  to the left when `by` is -1. It's the same one when there's no further to go. */
export function moveAlong(
  puzzle: HandMeDowns,
  handed: Handed,
  letter: LetterOf,
  by: 1 | -1,
): Handed {
  const letters = lettersOn(puzzle, handed);
  const word = letters.find((held) => held.some((one) => isSameLetter(one, letter))) ?? [];
  const at = word.findIndex((one) => isSameLetter(one, letter));
  const beside = word[at + by];
  if (letters[letter.word] === word || !beside) return handed;
  word.splice(at, 1);
  word.splice(at + by, 0, letter);
  return carriedBy(puzzle, letters);
}

/** Whether a word is done: every arrow that leaves it and every one that comes to it carries a
 *  letter, and it's another real word now. */
export function isNewWord(puzzle: HandMeDowns, handed: Handed, word: number): boolean {
  const { arrows } = boards[puzzle.board];
  const isWaiting = arrows.some(
    ({ from, to }, index) => (from === word || to === word) && !handed[index],
  );
  return !isWaiting && (puzzle.becomes[word] ?? []).includes(readWord(puzzle, handed, word));
}

/** What the letters that a word has now read. */
export function readWord(puzzle: HandMeDowns, handed: Handed, word: number): string {
  const letters = lettersOn(puzzle, handed)[word] ?? [];
  return letters.map((one) => puzzle.words[one.word]?.[one.letter]).join("");
}

/** Whether every word is a new one. */
export function areAllNew(puzzle: HandMeDowns, handed: Handed): boolean {
  return puzzle.words.every((_, word) => isNewWord(puzzle, handed, word));
}

/** What's kept of a solved board, or null while an arrow carries nothing. */
export function handedDown(handed: Handed): HandedDown | null {
  const carried = handed.filter((carries) => carries !== null);
  if (carried.length < handed.length) return null;
  return {
    letters: carried.map(({ letter }) => letter).join(""),
    places: carried.map(({ place }) => place).join(""),
  };
}

/** The solved board that was kept, or null when it isn't one of the puzzle's. */
export function handedFrom(puzzle: HandMeDowns, { letters, places }: HandedDown): Handed | null {
  const handed = [...letters].map((letter, index) => ({
    letter: Number(letter),
    place: Number(places[index]),
  }));
  return isHanded(puzzle, handed) && areAllNew(puzzle, handed) ? handed : null;
}

/** Whether something read from outside is what the arrows of a puzzle carry. */
export function isHanded(puzzle: HandMeDowns, handed: unknown): handed is Handed {
  const { arrows } = boards[puzzle.board];
  if (!Array.isArray(handed) || handed.length !== arrows.length) return false;
  const isWhole = handed.every(
    (carries) =>
      carries === null || (Number.isInteger(carries?.letter) && Number.isInteger(carries?.place)),
  );
  if (!isWhole) return false;
  const onceRead = carriedBy(puzzle, lettersOn(puzzle, handed));
  return handed.every(
    (carries, index) =>
      carries === null ||
      (carries.letter === onceRead[index]?.letter &&
        carries.place === onceRead[index]?.place &&
        puzzle.words[arrows[index]?.from as number]?.[carries.letter] !== undefined),
  );
}

/** A puzzle in few characters, as it's kept on a device. */
export function writeHandMeDowns({ board, language, words, becomes }: HandMeDowns): string {
  return JSON.stringify({ b: board, l: language, w: words, a: becomes });
}

/** The puzzle that `writeHandMeDowns` wrote. */
export function readHandMeDowns(written: string): HandMeDowns {
  const { b, l, w, a } = JSON.parse(written);
  return { board: b, language: l, words: w, becomes: a };
}

function arrow(from: number, to: number): Arrow {
  return { from, to };
}

function isSameLetter(one: LetterOf, other: LetterOf): boolean {
  return one.word === other.word && one.letter === other.letter;
}

function takeOut(letters: LetterOf[][], letter: LetterOf) {
  for (const word of letters) {
    const at = word.findIndex((one) => isSameLetter(one, letter));
    if (at >= 0) word.splice(at, 1);
  }
}

function putHome(letters: LetterOf[][], letter: LetterOf) {
  takeOut(letters, letter);
  const home = letters[letter.word] ?? [];
  const before = home.findLastIndex(
    (one) => one.word === letter.word && one.letter < letter.letter,
  );
  home.splice(before + 1, 0, letter);
}

function carriedBy({ board }: HandMeDowns, letters: readonly (readonly LetterOf[])[]): Handed {
  return boards[board].arrows.map(({ from, to }) => {
    const place = letters[to]?.findIndex(({ word }) => word === from) ?? -1;
    const letter = letters[to]?.[place]?.letter;
    return letter === undefined ? null : { letter, place };
  });
}
