import type { Blanket, LaidCloths } from "@foyer/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BlanketGame, leftOn } from "../src/puzzle/blanket/blanket-game";
import { layBlanket, toLayOut } from "../src/puzzle/blanket/board-layout";
import { clothAt } from "../src/puzzle/blanket/cloth-fingers";
import { LayingHands } from "../src/puzzle/blanket/laying-hands";

const plain: Blanket = { size: 3, numbers: "110121011", cloths: ["a-", "a|"], twist: null };
const crossed: Blanket = { size: 3, numbers: "010121010", cloths: ["3-", "e|"], twist: null };
const withScissors: Blanket = {
  size: 3,
  numbers: "111001000",
  cloths: [],
  twist: { is: "scissors", long: "4|" },
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

const settle = () => vi.runAllTimers();

function gameOf(blanket: Blanket, laid: LaidCloths | null = null) {
  const [left, solved, say] = [vi.fn(), vi.fn(), vi.fn()];
  const game = new BlanketGame(blanket, laid, { left, solved, say });
  const room = { width: 300, height: 600 };
  const hands = new LayingHands(game, () => layBlanket(toLayOut(blanket), room));
  const shown = () => game.shown.get();
  const lay = (index: number, corner: number) => {
    hands.pickUp(index);
    game.holdOver(corner);
    hands.letGo("here");
    settle();
  };
  return {
    game,
    hands,
    left,
    solved,
    shown,
    lay,
    corners: () => shown().laid.corners,
    numbers: () => leftOn(blanket, shown()).join(""),
    said: () => say.mock.lastCall?.[0],
  };
}

describe("a blanket that someone makes", () => {
  it("counts a cloth held above its squares, and one that lies on them", () => {
    const { game, lay, numbers } = gameOf(plain);
    game.takeHold(0);
    expect(numbers()).toBe("110121011");
    game.holdOver(0);
    expect(numbers()).toBe("000011011");
    game.holdOver(null);
    expect(numbers()).toBe("110121011");
    lay(0, 0);
    expect(numbers()).toBe("000011011");
  });

  it("counts a cloth that was let go of only once it lies", () => {
    const { game, hands, numbers, corners } = gameOf(plain);
    game.takeHold(0);
    game.holdOver(0);
    hands.letGo("here");
    expect(corners()).toEqual([0, null]);
    expect(numbers()).toBe("110121011");
    settle();
    expect(numbers()).toBe("000011011");
  });

  it("puts a cloth back where it was when it doesn't fit, and says which squares it can't cover", () => {
    const { game, lay, left, corners, shown, said } = gameOf(plain);
    lay(1, 4);
    left.mockClear();
    lay(0, 3);
    expect(corners()).toEqual([null, 4]);
    expect(shown().refused).toEqual({ count: 1, squares: [6, 7] });
    expect(said()).toBe(
      "held over row 2, column 1, it doesn’t fit, 1 square is done already, and there’s no square under 1 of it",
    );
    lay(1, 1);
    expect(corners()).toEqual([null, 4]);
    expect(shown().refused.count).toBe(2);
    expect(left).not.toHaveBeenCalled();
    game.undo();
    expect(corners()).toEqual([null, null]);
  });

  it("puts a cloth of the board beside it when it's tapped, and leaves one beside it there", () => {
    const { game, hands, lay, left, corners } = gameOf(plain);
    lay(0, 0);
    game.takeHold(0);
    hands.letGo("tapped");
    settle();
    expect(corners()).toEqual([null, null]);
    expect(left).toHaveBeenLastCalledWith(null);
    left.mockClear();
    game.takeHold(1);
    hands.letGo("tapped");
    settle();
    expect(left).not.toHaveBeenCalled();
  });

  it("puts a cloth beside the board when it's let go of off it, or over the edge back where it was", () => {
    const { game, hands, lay, corners } = gameOf(plain);
    lay(0, 0);
    game.takeHold(0);
    game.holdOver(null);
    hands.letGo("back");
    settle();
    expect(corners()).toEqual([0, null]);
    game.takeHold(0);
    game.holdOver(null);
    hands.letGo("beside");
    settle();
    expect(corners()).toEqual([null, null]);
  });

  it("is over once every cloth lies and no number is left, and nothing moves any more", () => {
    const { game, hands, lay, solved, corners, shown } = gameOf(plain);
    lay(0, 0);
    expect(solved).not.toHaveBeenCalled();
    hands.pickUp(1);
    game.holdOver(4);
    hands.letGo("here");
    expect(solved.mock.calls).toMatchObject([[{ blanket: { columns: "01", rows: "01", cut: 0 } }]]);
    expect(shown().isFinished).toBe(false);
    settle();
    expect(shown().isFinished).toBe(true);

    expect(game.takeHold(0)).toBe(false);
    game.undo();
    game.startOver();
    expect(corners()).toEqual([0, 4]);
    expect(solved).toHaveBeenCalledTimes(1);
  });

  it("takes cloths back one by one, or all at once", () => {
    const { game, lay, left, corners } = gameOf(crossed);
    expect(game.hasBegun.get()).toBe(false);
    lay(0, 0);
    expect(corners()).toEqual([null, null]);
    expect(game.hasBegun.get()).toBe(false);
    lay(1, 1);
    lay(1, 1);
    game.undo();
    expect(corners()).toEqual([null, null]);
    expect(game.hasBegun.get()).toBe(false);
    lay(1, 1);
    game.startOver();
    expect(corners()).toEqual([null, null]);
    expect(left).toHaveBeenLastCalledWith(null);
  });

  it("has a cloth that Undo laid again be under a finger there", () => {
    const { game, hands, lay, corners } = gameOf(plain);
    lay(0, 0);
    hands.putAway(0);
    settle();
    game.undo();
    expect(corners()).toEqual([0, null]);
    expect(clothAt(game, hands.layout, { x: 100, y: 100 })).toBe(0);
  });

  it("puts a held cloth back before it takes the last change back", () => {
    const { game, lay, corners, shown } = gameOf(plain);
    lay(0, 0);
    game.takeHold(1);
    game.holdOver(4);
    game.undo();
    expect(shown().held).toBeNull();
    expect(corners()).toEqual([null, null]);
  });

  it("goes on from the cloths laid before, which can be taken back too", () => {
    const { game, lay, solved, corners } = gameOf(plain, { corners: [0, null], cut: 0 });
    expect(game.hasBegun.get()).toBe(true);
    game.look();
    expect(solved).not.toHaveBeenCalled();
    game.undo();
    expect(corners()).toEqual([null, null]);
    lay(0, 0);
    lay(1, 4);
    expect(solved).toHaveBeenCalledTimes(1);
  });

  it("is over at once when the cloths laid before had finished it", () => {
    const { game, solved } = gameOf(plain, { corners: [0, 4], cut: 0 });
    game.look();
    game.look();
    expect(solved).toHaveBeenCalledTimes(1);
    expect(game.isOver).toBe(true);
  });

  it("says what each change left to do", () => {
    const { game, lay, said } = gameOf(plain);
    lay(0, 0);
    expect(said()).toBe("Cloth 1 laid on row 1, column 1. 4 squares wait for more, 1 cloth left");
    game.undo();
    expect(said()).toBe("Taken back. 7 squares wait for more, 2 cloths left");
    lay(0, 0);
    game.startOver();
    expect(said()).toMatch(/^Started over\. /);
  });
});

describe("the long cloth", () => {
  it("is in two once it's cut, which is one step to take back", () => {
    const { game, hands, left, corners, shown, said } = gameOf(withScissors);
    hands.cut(3);
    expect(shown()).toMatchObject({ cutting: 3, laid: { cut: 0 } });
    settle();
    expect(shown()).toMatchObject({ cutting: 0, laid: { cut: 3 } });
    expect(corners()).toEqual([null, null]);
    expect(said()).toBe("Cut in two, one part 3 squares long and the other 1");
    expect(left).toHaveBeenLastCalledWith({ corners: [null, null], cut: 3 });
    hands.cut(1);
    expect(shown().laid.cut).toBe(3);
    game.undo();
    expect(shown().laid).toEqual({ corners: [], cut: 0 });
    expect(left).toHaveBeenLastCalledWith(null);
  });

  it("is sewn back when a part is tapped while neither lies on the board", () => {
    const { game, hands, lay, solved, shown } = gameOf(withScissors);
    hands.cut(3);
    settle();
    lay(0, 0);
    hands.putAway(1);
    settle();
    expect(shown().laid).toEqual({ corners: [0, null], cut: 3 });
    hands.putAway(0);
    settle();
    hands.putAway(1);
    settle();
    expect(shown().laid).toEqual({ corners: [], cut: 0 });
    game.undo();
    expect(shown().laid).toEqual({ corners: [null, null], cut: 3 });
    lay(0, 0);
    lay(1, 5);
    expect(solved.mock.calls).toMatchObject([[{ blanket: { columns: "02", rows: "01", cut: 3 } }]]);
  });

  it("is cut at once when a cloth is taken meanwhile", () => {
    const blanket: Blanket = { ...withScissors, numbers: "222001000", cloths: ["d-"] };
    const { game, hands, shown } = gameOf(blanket);
    hands.cut(3);
    game.takeHold(0);
    expect(shown()).toMatchObject({ cutting: 0, laid: { cut: 3 }, held: { index: 0 } });
  });
});

describe("a cloth held with the keyboard", () => {
  it("starts over the first squares of the board, moves within its edges, and is laid", () => {
    const { hands, shown, corners, said } = gameOf(plain);
    hands.pickUp(1);
    expect(shown().held).toMatchObject({ index: 1, over: 0 });
    hands.nudge(-1, 0);
    hands.nudge(0, -1);
    expect(shown().held?.over).toBe(0);
    hands.nudge(1, 0);
    hands.nudge(1, 0);
    hands.nudge(0, 1);
    expect(shown().held?.over).toBe(4);
    expect(said()).toBe("held over row 2, column 2, it fits");
    hands.layDown();
    settle();
    expect(corners()).toEqual([null, 4]);
  });

  it("stays held where it doesn't fit", () => {
    const { hands, shown, corners, said } = gameOf(plain);
    hands.pickUp(0);
    hands.nudge(1, 0);
    hands.layDown();
    settle();
    expect(shown().held).toMatchObject({ index: 0, over: 1 });
    expect(shown().refused.squares).toEqual([2]);
    expect(said()).toMatch(/^held over row 1, column 2, it doesn’t fit/);
    hands.letGo("back");
    settle();
    expect(shown().held).toBeNull();
    expect(corners()).toEqual([null, null]);
  });

  it("goes back to where it lay", () => {
    const { hands, lay, left, corners } = gameOf(plain);
    lay(0, 0);
    left.mockClear();
    hands.pickUp(0);
    hands.nudge(0, 1);
    hands.letGo("back");
    settle();
    expect(corners()).toEqual([0, null]);
    expect(left).not.toHaveBeenCalled();
  });
});
