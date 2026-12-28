import {
  addDays,
  type Handed,
  handMeDownsKindOf,
  handOn,
  lettersOn,
  nothingHanded,
  type WordBoardName,
  wordBoard,
} from "@foyer/shared";
import { describe, expect, it } from "vitest";
import {
  goesFrom,
  goesOnTo,
  layWords,
  lengthsOf,
  letterAt,
  middleOfLetter,
  type WordLay,
} from "../src/puzzle/hand-me-downs/words-layout";

const weeks = Array.from({ length: 14 }, (_, after) => addDays("2026-12-28", after));
const names = [...new Set(weeks.map((day) => handMeDownsKindOf(day).board))];

const rooms = [
  ["a small phone", { width: 296, height: 380 }, 60],
  ["a phone", { width: 366, height: 650 }, 60],
  ["an iPad", { width: 640, height: 680 }, 72],
  ["a low window", { width: 640, height: 300 }, 72],
] as const;

const word = (length: number) => "abcdefg".slice(0, length);

function puzzleOn(board: WordBoardName) {
  const { rows, arrows } = wordBoard(board);
  const words = rows.flat().map((at) => {
    const isBeside = rows.some((row) => row.length > 1 && row.includes(at));
    const handsOnTwo = arrows.filter(({ from }) => from === at).length > 1;
    return word(isBeside ? 4 : handsOnTwo ? 7 : 5);
  });
  return { board, language: "en", words, becomes: words.map(() => []) } as const;
}

describe("the words of a board", () => {
  const boards = names.flatMap((name) => rooms.map((room) => [name, ...room] as const));

  it("are laid out for all ten boards", () => expect(names).toHaveLength(10));

  it.each(boards)("%s fits on %s, with every letter it can get", (name, _, room, most) => {
    const puzzle = puzzleOn(name);
    const board = wordBoard(name);
    const lengths = lengthsOf(puzzle, board);
    const layout = layWords(board, lengths, room, most);
    expect(layout.width).toBeLessThanOrEqual(room.width);
    expect(layout.height).toBeLessThanOrEqual(room.height);
    expect(layout.letter).toBeLessThanOrEqual(most);
    for (const row of board.rows) {
      const ends = row.map((at) => {
        const lay = layout.words[at] as WordLay;
        const count = lengths[at] ?? 0;
        const left = middleOfLetter(lay, 0, count).x - lay.letter / 2;
        return [left, middleOfLetter(lay, count - 1, count).x + lay.letter / 2] as const;
      });
      expect(ends[0]?.[0]).toBeGreaterThanOrEqual(0);
      expect(ends.at(-1)?.[1]).toBeLessThanOrEqual(room.width);
      if (ends[1]) expect(ends[0]?.[1]).toBeLessThan(ends[1][0]);
    }
  });
});

describe("where a letter goes", () => {
  const puzzle = {
    board: "diamond",
    language: "en",
    words: ["joking", "crew", "were", "seen"],
    becomes: [[], [], [], []],
  } as const;
  const board = wordBoard("diamond");
  const layout = layWords(board, lengthsOf(puzzle, board), { width: 366, height: 650 }, 60);
  const lay = (at: number) => layout.words[at] as WordLay;
  const start = nothingHanded(puzzle);
  const letterIn = (handed: Handed, at: number, place: number) => {
    const letters = lettersOn(puzzle, handed);
    return letterAt(layout, letters, middleOfLetter(lay(at), place, letters[at]?.length ?? 0));
  };

  it("is the one under a finger, or none beside them", () => {
    expect(letterIn(start, 0, 5)).toEqual({ word: 0, letter: 5 });
    expect(letterIn(start, 2, 0)).toEqual({ word: 2, letter: 0 });
    const letters = lettersOn(puzzle, start);
    expect(letterAt(layout, letters, { x: 2, y: lay(1).y })).toBeNull();
    expect(letterAt(layout, letters, { x: lay(0).x, y: lay(0).y + layout.letter })).toBeNull();
  });

  it("goes to the nearest of its own word and those its arrows point at", () => {
    const k = { word: 0, letter: 2 };
    const goes = (x: number, y: number) => goesFrom(puzzle, start, layout, k, { x, y });
    expect(goes(lay(1).x, lay(1).y)).toEqual({ to: 1, place: 2 });
    expect(goes(0, lay(1).y)).toEqual({ to: 1, place: 0 });
    expect(goes(366, lay(2).y)).toEqual({ to: 2, place: 4 });
    expect(goes(lay(0).x, lay(0).y + 5)).toBeNull();
    expect(goes(lay(2).x, lay(3).y + 200)?.to).toBe(2);
  });

  it("goes right below where it's tapped, to the word that has none from there yet", () => {
    const [j, g] = [
      { word: 0, letter: 0 },
      { word: 0, letter: 5 },
    ];
    expect(goesOnTo(puzzle, start, layout, j)).toEqual({ to: 1, place: 1 });
    expect(goesOnTo(puzzle, start, layout, g)).toEqual({ to: 2, place: 3 });
    const handed = handOn(puzzle, start, j, 1, 1);
    expect(goesOnTo(puzzle, handed, layout, { word: 0, letter: 1 })?.to).toBe(2);
    expect(goesOnTo(puzzle, handed, layout, j)).toBeNull();
    expect(goesOnTo(puzzle, handed, layout, { word: 3, letter: 0 })).toBeNull();
  });
});
