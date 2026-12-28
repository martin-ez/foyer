import { type Handed, type HandMeDowns, readWord } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ToldOfPlay } from "../src/puzzle/game";
import { HandMeDownsPlay } from "../src/puzzle/hand-me-downs/hand-me-downs-play";

const puzzle: HandMeDowns = {
  board: "line of three",
  language: "en",
  words: ["plan", "pool", "mist"],
  becomes: [["pan"], ["poll"], ["moist"]],
};
const l = { word: 0, letter: 1 };
const n = { word: 0, letter: 3 };
const o = { word: 1, letter: 2 };
const toPool = { to: 1, place: 2 };
const toMist = { to: 2, place: 1 };

const told = {
  left: vi.fn<ToldOfPlay<Handed>["left"]>(),
  solved: vi.fn<ToldOfPlay<Handed>["solved"]>(),
  say: vi.fn<ToldOfPlay<Handed>["say"]>(),
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

const start = (left: Handed | null = null) => new HandMeDownsPlay(puzzle, left, told);
const reads = ({ board }: HandMeDownsPlay) =>
  puzzle.words.map((_, word) => readWord(puzzle, board.shown.get().handed, word));

describe("a game of Hand-me-downs", () => {
  it("hands a letter on, takes it home, and says how the words read then", () => {
    const play = start();
    play.hand(l, toPool);
    expect(reads(play)).toEqual(["pan", "polol", "mist"]);
    expect(told.say).toHaveBeenLastCalledWith(
      "L handed to word 2. Word 1 reads pan, a new word. Word 2 reads polol",
    );
    play.hand(l, null);
    expect(reads(play)).toEqual(puzzle.words);
    expect(told.say).toHaveBeenLastCalledWith(
      "L is back in word 1. Word 1 reads plan. Word 2 reads pool",
    );
  });

  it("moves a letter along its new word, and does nothing at its end", () => {
    const play = start();
    play.hand(l, toPool);
    play.moveAlong(l, -1);
    expect(reads(play)[1]).toBe("plool");
    expect(told.say).toHaveBeenLastCalledWith("Word 2 reads plool");
    play.moveAlong(l, -1);
    const calls = told.say.mock.calls.length;
    play.moveAlong(l, -1);
    expect(reads(play)[1]).toBe("lpool");
    expect(told.say).toHaveBeenCalledTimes(calls);
  });

  it("sends the first letter home when a second goes along the same arrow", () => {
    const play = start();
    play.hand(l, toPool);
    play.hand(n, { to: 1, place: 0 });
    expect(reads(play)).toEqual(["pla", "npool", "mist"]);
  });

  it("takes moves back one by one, or all at once", () => {
    const play = start();
    expect(play.hasBegun.get()).toBe(false);
    play.hand(l, toPool);
    play.hand(o, { to: 2, place: 0 });
    play.undo();
    expect(reads(play)).toEqual(["pan", "polol", "mist"]);
    expect(told.say).toHaveBeenLastCalledWith("Undone. Word 2 reads polol. Word 3 reads mist");
    expect(play.hasBegun.get()).toBe(true);
    play.undo();
    expect(reads(play)).toEqual(puzzle.words);
    expect(play.hasBegun.get()).toBe(false);
    play.undo();
    play.hand(l, toPool);
    play.hand(o, { to: 2, place: 0 });
    play.startOver();
    expect(reads(play)).toEqual(puzzle.words);
    expect(play.hasBegun.get()).toBe(false);
  });

  it("tells what to keep after each move, and nothing once every letter is home", () => {
    const play = start();
    play.hand(l, toPool);
    expect(told.left).toHaveBeenLastCalledWith([{ letter: 1, place: 2 }, null]);
    play.hand(l, null);
    expect(told.left).toHaveBeenLastCalledWith(null);
  });

  it("goes on from what was left, whose letters can be taken back one by one", () => {
    const play = start([
      { letter: 1, place: 0 },
      { letter: 2, place: 1 },
    ]);
    expect(reads(play)).toEqual(["pan", "lpol", "moist"]);
    expect(play.hasBegun.get()).toBe(true);
    play.undo();
    expect(reads(play)).toEqual(["pan", "lpool", "mist"]);
    play.undo();
    expect(reads(play)).toEqual(puzzle.words);
    expect(play.hasBegun.get()).toBe(false);
  });

  it("is over once every word is new, and then nothing moves any more", () => {
    const play = start();
    play.hand(l, toPool);
    play.hand(o, toMist);
    expect(play.isOver).toBe(true);
    expect(reads(play)).toEqual(["pan", "poll", "moist"]);
    expect(told.solved.mock.calls).toMatchObject([
      [{ handMeDowns: { letters: "12", places: "21" } }],
    ]);
    play.hand(l, null);
    play.undo();
    play.startOver();
    play.look();
    expect(reads(play)).toEqual(["pan", "poll", "moist"]);
    expect(told.solved).toHaveBeenCalledOnce();
  });

  it("is over as someone looks at one that was left solved", () => {
    const play = start([
      { letter: 1, place: 2 },
      { letter: 2, place: 1 },
    ]);
    expect(play.isOver).toBe(false);
    play.look();
    expect(play.isOver).toBe(true);
    expect(told.solved).toHaveBeenCalledOnce();
  });
});

describe("a letter under a finger", () => {
  const at = { x: 40, y: 90 };

  it("shows the words as they'd be if it were let go of, and counts once it is", () => {
    const { board } = start();
    board.takeHold(l);
    board.pull(at, toPool);
    const { x, y } = board.motionOf(l);
    expect([x.value, y.value]).toEqual([40, 90]);
    expect(readWord(puzzle, board.shown.get().handed, 1)).toBe("polol");
    expect(readWord(puzzle, board.handed, 1)).toBe("pool");

    const before = board.letGo();
    expect(before && readWord(puzzle, before, 1)).toBe("pool");
    expect(readWord(puzzle, board.handed, 1)).toBe("polol");
  });

  it("changes nothing where it came from, or when the device takes the finger away", () => {
    const { board } = start();
    board.takeHold(l);
    board.pull(at, toPool);
    board.pull(at, null);
    expect(board.letGo()).toBeNull();

    board.takeHold(l);
    board.pull(at, toPool);
    board.drop();
    expect(board.shown.get()).toMatchObject({ held: null, handed: [null, null] });
  });

  it("leaves the letters handed to its word where they were when it's brought back", () => {
    const play = start();
    play.hand(l, toPool);
    const { board } = play;
    board.takeHold(o);
    board.pull(at, toMist);
    board.pull(at, null);
    expect(board.letGo()).toBeNull();
    expect(reads(play)).toEqual(["pan", "polol", "mist"]);
  });
});
