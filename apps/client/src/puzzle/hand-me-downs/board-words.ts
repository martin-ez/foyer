import {
  type Handed,
  type HandMeDowns,
  handMeDownsKindOf,
  handsOnTo,
  isNewWord,
  type LetterOf,
  lettersOn,
  listed,
  readWord,
  wordBoard,
} from "@foyer/shared";
import type { SetApart } from "../game";

/** What screen readers say of a word: which it is, what its letters read, which is in the language of
 *  the puzzle, and then its letters one by one, whether it's a new word and where its arrows go. */
export function wordWords(
  puzzle: HandMeDowns,
  handed: Handed,
  word: number,
): { which: string; reads: string; says: string } {
  const reads = readWord(puzzle, handed, word);
  const spelled = [...reads.toUpperCase()].join(" ");
  const isNew = isNewWord(puzzle, handed, word) ? ", a new word" : "";
  const to = handsOnTo(puzzle, word).map((each) => `${each + 1}`);
  const goes =
    to.length === 0
      ? "No arrow leaves it"
      : to.length === 1
        ? `Its arrow goes to word ${to[0]}`
        : `Its arrows go to words ${listed(to)}`;
  return { which: `Word ${word + 1}: `, reads, says: `, ${spelled}${isNew}. ${goes}` };
}

/** What screen readers say of a letter: which it is, and the word it's in now. */
export function letterWords(puzzle: HandMeDowns, handed: Handed, letter: LetterOf): string {
  const word = wordOf(puzzle, handed, letter);
  const isHanded = word !== letter.word;
  return `${nameOf(puzzle, letter)}, ${isHanded ? "handed to" : "in"} word ${word + 1}`;
}

/** What a move did to a letter, and what each word it changed reads, for screen readers. */
export function movedWords(
  puzzle: HandMeDowns,
  before: Handed,
  now: Handed,
  letter: LetterOf,
): string {
  const [from, to] = [before, now].map((handed) => wordOf(puzzle, handed, letter));
  const name = nameOf(puzzle, letter);
  const isHome = to === letter.word;
  const went = isHome
    ? `${name} is back in word ${letter.word + 1}`
    : `${name} handed to word ${Number(to) + 1}`;
  return [...(from === to ? [] : [went]), ...changedWords(puzzle, before, now)].join(". ");
}

/** What taking moves back did, in a word, and what each word that changed reads, for screen
 *  readers. */
export function wentBackWords(
  did: string,
  puzzle: HandMeDowns,
  before: Handed,
  now: Handed,
): string {
  return [did, ...changedWords(puzzle, before, now)].join(". ");
}

/** What the page says once the puzzle of a day is solved. */
export function solvedWords(day: string): string {
  const count = wordBoard(handMeDownsKindOf(day).board).rows.flat().length;
  return `${["Three", "Four", "Five"][count - 3]} new words`;
}

/** How the page says that the words of a day are in Spanish, or null when they aren't. */
export function languageWords(day: string): SetApart | null {
  if (handMeDownsKindOf(day).language !== "es") return null;
  return { above: "En español, sin acentos", afterDay: ", en español", isExplained: false };
}

function changedWords(puzzle: HandMeDowns, before: Handed, now: Handed): string[] {
  return puzzle.words.flatMap((_, word) => {
    const reads = readWord(puzzle, now, word);
    if (reads === readWord(puzzle, before, word)) return [];
    const isNew = isNewWord(puzzle, now, word) ? ", a new word" : "";
    return [`Word ${word + 1} reads ${reads}${isNew}`];
  });
}

function wordOf(puzzle: HandMeDowns, handed: Handed, { word, letter }: LetterOf): number {
  return lettersOn(puzzle, handed).findIndex((letters) =>
    letters.some((one) => one.word === word && one.letter === letter),
  );
}

function nameOf({ words }: HandMeDowns, { word, letter }: LetterOf): string {
  return (words[word]?.[letter] ?? "").toUpperCase();
}
