import {
  type Handed,
  type HandMeDowns,
  handMeDownsKindOf,
  isHanded,
  makeHandMeDownsOf,
  type PuzzleLanguage,
  readHandMeDowns,
  type WordLists,
  wordBoard,
} from "@foyer/shared";

const lists: Record<PuzzleLanguage, () => Promise<WordLists>> = {
  en: () => import("@foyer/shared/words/en"),
  es: () => import("@foyer/shared/words/es"),
};

/** Makes the puzzle of a day, a little with each step, once the words of its language are there. They
 *  only load for this, as they're many. */
export function* makeWithWords(day: string): Generator<Promise<unknown> | undefined, HandMeDowns> {
  let words: WordLists | null = null;
  const loaded = lists[handMeDownsKindOf(day).language]().then((loaded) => {
    words = loaded;
  });
  while (words === null) yield loaded;
  return yield* makeHandMeDownsOf(day, words);
}

/** The puzzle a device kept, or null when it's of another kind than that of its day. */
export function wordsOfDay(written: string, day: string): HandMeDowns | null {
  const puzzle = readHandMeDowns(written);
  const { board, language } = handMeDownsKindOf(day);
  const count = wordBoard(board).rows.flat().length;
  const isOfDay = puzzle.board === board && puzzle.language === language;
  return isOfDay && puzzle.words.length === count && puzzle.becomes.length === count
    ? puzzle
    : null;
}

/** What a device kept of a puzzle left halfway, or null when its arrows can't carry that. */
export function fittingLetters(puzzle: HandMeDowns, kept: unknown): Handed | null {
  return isHanded(puzzle, kept) ? kept : null;
}
