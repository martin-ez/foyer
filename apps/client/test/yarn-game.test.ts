import { type Puzzle, readPuzzle, type Slide, squaresAfter, writePuzzle } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { yarnOfDay } from "../src/puzzle/yarn/kept-yarn";
import { PuzzleGame } from "../src/puzzle/yarn/puzzle-game";
import { SlidingBoard } from "../src/puzzle/yarn/sliding-board";

const row = (line: number, by: number): Slide => ({ axis: "row", line, by });
const column = (line: number, by: number): Slide => ({ axis: "column", line, by });

const plain = readPuzzle('{"n":3,"e":"><AB><BA><CC","s":"010011211"}');
const pinned = readPuzzle('{"n":3,"e":"BB><CAA><><C","s":"001002122","pin":3}');
const tied = readPuzzle('{"n":3,"e":"><CC><B><BAA","s":"110200010","tied":[1,0]}');
const cat = readPuzzle('{"n":3,"e":"CC><B><><AAB","s":"100022122","cat":[6,3,4,7]}');

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

const settle = () => vi.runAllTimers();

describe("a board of the puzzle under a finger", () => {
  it("shows what's held as it would be on its nearest place", () => {
    const board = new SlidingBoard(plain);
    board.takeHold("row", 0);
    board.pull(0.4);
    expect(board.offset.value).toBeCloseTo(0.4);
    expect(board.shown.get().squares).toBe(plain.squares);

    board.pull(0.6);
    expect(board.shown.get().squares).toBe(squaresAfter(plain, [row(0, 1)]));
    board.pull(-0.6);
    expect(board.shown.get().squares).toBe(squaresAfter(plain, [row(0, 2)]));
    expect(board.shown.get().count).toBe(0);
  });

  it("settles on the nearest place once it's let go of, which is a slide unless it went back", () => {
    const board = new SlidingBoard(plain);
    board.takeHold("column", 1);
    board.pull(0.4);
    expect(board.letGo()).toBe(false);
    settle();
    expect(board.shown.get()).toMatchObject({ squares: plain.squares, slides: [], moving: null });

    board.takeHold("column", 1);
    board.pull(-0.7);
    expect(board.letGo()).toBe(true);
    settle();
    expect(board.offset.value).toBe(-1);
    expect(board.shown.get()).toMatchObject({ slides: [column(1, 2)], count: 1, moving: null });
  });

  it("doesn't take a row dragged all the way round for a slide", () => {
    const board = new SlidingBoard(plain);
    board.takeHold("row", 0);
    board.pull(4);
    expect(board.letGo()).toBe(false);
    settle();
    expect(board.shown.get()).toMatchObject({ squares: plain.squares, slides: [], moving: null });
  });

  it("goes back to where it was when the finger is taken away", () => {
    const board = new SlidingBoard(plain);
    board.takeHold("row", 0);
    board.pull(1);
    board.drop();
    settle();
    expect(board.shown.get()).toMatchObject({ squares: plain.squares, count: 0, moving: null });
  });

  it("lets what the pin holds give way only a little", () => {
    const board = new SlidingBoard(pinned);
    board.takeHold("row", 1);
    board.pull(2);
    expect(board.offset.value).toBeGreaterThan(0);
    expect(board.offset.value).toBeLessThan(0.1);
    expect(board.letGo()).toBe(false);
    settle();
    expect(board.shown.get().squares).toBe(pinned.squares);
  });

  it("moves what's tied together as one", () => {
    const board = new SlidingBoard(tied);
    board.takeHold("column", 1);
    expect(board.shown.get().moving?.lines).toEqual([0, 1]);
    board.takeHold("column", 2);
    expect(board.shown.get().moving?.lines).toEqual([2]);
  });

  it("finishes a slide at once when something else is taken hold of", () => {
    const board = new SlidingBoard(plain);
    board.slide("row", 0, 1);
    board.takeHold("row", 1);
    expect(board.shown.get()).toMatchObject({
      squares: squaresAfter(plain, [row(0, 1)]),
      moving: { lines: [1], by: 0 },
    });
  });
});

describe("a puzzle the device kept", () => {
  it("is read again on its day, and never on a day of another size or twist", () => {
    const [monday, tuesday, thursday] = ["2026-12-28", "2026-12-29", "2026-12-31"];
    expect(yarnOfDay(writePuzzle(plain), monday)).toEqual(plain);
    expect(yarnOfDay(writePuzzle(pinned), tuesday)).toEqual(pinned);
    expect(yarnOfDay(writePuzzle(plain), tuesday)).toBeNull();
    expect(yarnOfDay(writePuzzle(plain), thursday)).toBeNull();
  });
});

describe("a game of the puzzle", () => {
  function gameOf(puzzle: Puzzle, slides: readonly Slide[] = []) {
    const [left, solved, say] = [vi.fn(), vi.fn(), vi.fn()];
    const game = new PuzzleGame(puzzle, slides, { left, solved, say });
    const shown = () => game.board.shown.get();
    return { game, left, solved, shown, said: () => say.mock.lastCall?.[0] };
  }

  it("counts a slide each time another row or column moves", () => {
    const { game, left, shown } = gameOf(plain);
    game.slide("row", 0, 1);
    game.slide("row", 0, 1);
    expect(shown().slides).toEqual([row(0, 2)]);
    game.slide("column", 0, 1);
    expect(shown().count).toBe(2);
    expect(left).toHaveBeenLastCalledWith([row(0, 2), column(0, 1)]);
    game.slide("column", 0, -1);
    expect(shown().count).toBe(1);
  });

  it("is over once it's solved, and nothing slides any more", () => {
    const { game, solved, shown } = gameOf(plain);
    game.slide("row", 1, -1);
    game.slide("row", 2, 1);
    expect(solved).not.toHaveBeenCalled();
    game.slide("column", 2, 1);
    const { squares } = shown();
    expect(solved.mock.calls).toEqual([[{ squares, slides: 3 }]]);
    expect(game.isOver).toBe(true);

    game.slide("row", 0, 1);
    game.undo();
    game.startOver();
    settle();
    expect(shown()).toMatchObject({ squares, count: 3 });
    expect(solved).toHaveBeenCalledTimes(1);
  });

  it("goes on from the slides made before", () => {
    const { game, solved, shown } = gameOf(plain, [row(1, 2), row(2, 1)]);
    expect(shown().count).toBe(2);
    game.look();
    expect(solved).not.toHaveBeenCalled();
    game.slide("column", 2, 1);
    expect(solved).toHaveBeenCalledTimes(1);
  });

  it("is over at once when the slides made before had solved it", () => {
    const { game, solved } = gameOf(plain, [row(1, 2), row(2, 1), column(2, 1)]);
    game.look();
    expect(solved).toHaveBeenCalledTimes(1);
    expect(game.isOver).toBe(true);
  });

  it("takes slides back one by one, or all at once", () => {
    const { game, left, shown } = gameOf(plain);
    game.slide("row", 0, 1);
    game.slide("column", 0, 1);
    game.undo();
    settle();
    expect(shown().squares).toBe(squaresAfter(plain, [row(0, 1)]));
    game.slide("column", 1, 1);
    game.startOver();
    expect(shown()).toMatchObject({ squares: plain.squares, slides: [], count: 0 });
    expect(left).toHaveBeenLastCalledWith(null);
  });

  it("has the cat walk on with each slide, and back when one is taken back", () => {
    const { game, shown } = gameOf(cat);
    expect(game.isHeld("row", 2)).toBe(true);
    game.slide("row", 1, 1);
    game.undo();
    expect(shown().count).toBe(0);
    expect(game.isHeld("row", 2)).toBe(true);
    game.slide("row", 1, 1);
    expect(game.isHeld("row", 2)).toBe(false);
    expect(game.isHeld("row", 1)).toBe(true);
  });

  it("counts every slide with the cat, of the same row too", () => {
    const { game, shown } = gameOf(cat);
    game.slide("row", 0, 1);
    game.slide("row", 0, 1);
    expect(shown().slides).toEqual([row(0, 1), row(0, 1)]);
  });

  it("says what each slide did, and what's held still", () => {
    const { game, said, shown } = gameOf(pinned);
    game.slide("row", 2, -1);
    expect(said()).toMatch(/^Row 3 slid 1 left\. (No colours cross|Two colours cross in \d)/);
    game.undo();
    expect(said()).toMatch(/^Slid back\. /);
    game.slide("column", 0, 1);
    expect(said()).toBe("Column 1 is held still");
    expect(shown().count).toBe(0);
    game.slide("row", 2, 1);
    game.startOver();
    expect(said()).toMatch(/^Started over\. /);
  });

  it("says that rows and columns tied together slid as one", () => {
    const { game, said } = gameOf(tied);
    game.slide("column", 1, 1);
    expect(said()).toMatch(/^Columns 1 and 2 slid 1 down\. /);
  });
});
