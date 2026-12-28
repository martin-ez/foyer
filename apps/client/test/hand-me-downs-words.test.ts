import {
  addDays,
  type Handed,
  type HandMeDowns,
  handMeDownsKindOf,
  handOn,
  nothingHanded,
  writeHandMeDowns,
} from "@foyer/shared";
import { describe, expect, it } from "vitest";
import {
  languageWords,
  letterWords,
  solvedWords,
  wordWords,
} from "../src/puzzle/hand-me-downs/board-words";
import { fittingLetters, makeWithWords, wordsOfDay } from "../src/puzzle/hand-me-downs/kept-words";

const inEnglish = "2026-12-28";
const inSpanish = "2027-01-06";

async function puzzleOf(day: string): Promise<HandMeDowns> {
  const making = makeWithWords(day);
  for (;;) {
    const { done, value } = making.next();
    if (done) return value;
    await value;
  }
}

describe("the puzzles of Hand-me-downs on a device", () => {
  it("are made once the words of the day's language are there", async () => {
    const making = makeWithWords(inEnglish);
    expect(making.next().value).toBeInstanceOf(Promise);
    expect(making.next().value).toBeInstanceOf(Promise);
    expect(await puzzleOf(inEnglish)).toMatchObject({ language: "en", board: "line of four" });
    expect(await puzzleOf(inSpanish)).toMatchObject({ language: "es", board: "line of five" });
  });

  it("are read as they were written, but not as another day's", async () => {
    const puzzle = await puzzleOf(inEnglish);
    const written = writeHandMeDowns(puzzle);
    expect(wordsOfDay(written, inEnglish)).toEqual(puzzle);
    expect(wordsOfDay(written, addDays(inEnglish, 1))).toBeNull();
    const shorter = writeHandMeDowns({ ...puzzle, words: puzzle.words.slice(1) });
    expect(wordsOfDay(shorter, inEnglish)).toBeNull();
  });

  it("go on from what their arrows can carry, and from nothing else", async () => {
    const puzzle = await puzzleOf(inEnglish);
    const kept = [{ letter: 0, place: 0 }, null, null];
    expect(fittingLetters(puzzle, kept)).toEqual(kept);
    for (const other of [null, "yarn", [], [null], [{ letter: 9, place: 0 }, null, null]]) {
      expect(fittingLetters(puzzle, other)).toBeNull();
    }
  });
});

describe("what the page of Hand-me-downs says", () => {
  it("only says the language of a day that's in Spanish", () => {
    expect(languageWords(inEnglish)).toBeNull();
    expect(languageWords(inSpanish)).toEqual({
      above: "En español, sin acentos",
      afterDay: ", en español",
      isExplained: false,
    });
  });

  it("counts the new words of the day's board", () => {
    const said = ["2026-12-28", "2027-01-05", "2027-01-06"].map((day) => [
      handMeDownsKindOf(day).board,
      solvedWords(day),
    ]);
    expect(said).toEqual([
      ["line of four", "Four new words"],
      ["ring of three", "Three new words"],
      ["line of five", "Five new words"],
    ]);
  });
});

describe("what screen readers say of a board", () => {
  const puzzle: HandMeDowns = {
    board: "diamond",
    language: "en",
    words: ["joking", "crew", "were", "seen"],
    becomes: [["join"], ["grew"], ["week"], ["screen"]],
  };
  const said = (handed: Handed) =>
    puzzle.words.map((_, word) => Object.values(wordWords(puzzle, handed, word)).join(""));

  it("says what each word reads, letter by letter, and where its arrows go", () => {
    expect(said(nothingHanded(puzzle))).toEqual([
      "Word 1: joking, J O K I N G. Its arrows go to words 2 and 3",
      "Word 2: crew, C R E W. Its arrow goes to word 4",
      "Word 3: were, W E R E. Its arrow goes to word 4",
      "Word 4: seen, S E E N. No arrow leaves it",
    ]);
  });

  it("says when one is a new word, and which word a letter was handed to", () => {
    const g = { word: 0, letter: 5 };
    const k = { word: 0, letter: 2 };
    const first = handOn(puzzle, nothingHanded(puzzle), g, 1, 0);
    const handed = handOn(puzzle, first, k, 2, 4);
    expect(said(handed)[0]).toBe(
      "Word 1: join, J O I N, a new word. Its arrows go to words 2 and 3",
    );
    expect(letterWords(puzzle, handed, g)).toBe("G, handed to word 2");
    expect(letterWords(puzzle, handed, { word: 0, letter: 0 })).toBe("J, in word 1");
  });
});
