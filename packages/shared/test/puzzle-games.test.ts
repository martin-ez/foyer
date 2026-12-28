import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";
import { PuzzleSolvedSchema } from "../src/gen/foyer/documents/v1/item_pb";
import { gamesSolved, isExplainedOnce, solvedProblem, withSolved } from "../src/puzzle-games";

const solved = (games: MessageInitShape<typeof PuzzleSolvedSchema>) =>
  create(PuzzleSolvedSchema, games);

const yarn = { squares: "012012012", slides: 3 };
const handMeDowns = { letters: "102", places: "013" };

describe("the games solved in a day", () => {
  it("are those with a board", () => {
    expect(gamesSolved(solved({}))).toEqual([]);
    expect(gamesSolved(solved(yarn))).toEqual(["yarn"]);
    expect(gamesSolved(solved({ handMeDowns }))).toEqual(["hand-me-downs"]);
    expect(gamesSolved(solved({ ...yarn, handMeDowns }))).toEqual(["yarn", "hand-me-downs"]);
  });

  it("grow by each other game, in either order", () => {
    const both = solved({ ...yarn, handMeDowns });

    expect(withSolved(solved(yarn), solved({ handMeDowns }))).toEqual(both);
    expect(withSolved(solved({ handMeDowns }), solved(yarn))).toEqual(both);
  });

  it("stay as they were when the game is there already", () => {
    const day = solved({ ...yarn, handMeDowns });

    expect(withSolved(day, solved({ squares: "210210210", slides: 9 }))).toBe(day);
    expect(withSolved(day, solved({ handMeDowns: { letters: "000", places: "000" } }))).toBe(day);
  });
});

describe("a solved game", () => {
  it("comes by itself, with a board of its own", () => {
    expect(solvedProblem(solved(yarn))).toBeNull();
    expect(solvedProblem(solved({ handMeDowns }))).toBeNull();
    expect(solvedProblem(solved({}))).not.toBeNull();
    expect(solvedProblem(solved({ ...yarn, handMeDowns }))).not.toBeNull();
    expect(solvedProblem(solved({ slides: 3, handMeDowns }))).not.toBeNull();
    expect(solvedProblem(solved({ ...yarn, slides: 2 }))).not.toBeNull();
  });

  it.each([
    ["102", "013", true],
    ["10234", "01356", true],
    ["10", "01", false],
    ["102345", "013567", false],
    ["102", "0135", false],
    ["1a2", "013", false],
    ["102", "", false],
  ])(
    "of Hand-me-downs with the letters %s and the places %s can be kept: %s",
    (letters, places, canBe) => {
      const problem = solvedProblem(solved({ handMeDowns: { letters, places } }));

      expect(problem === null).toBe(canBe);
    },
  );
});

describe("what's explained once", () => {
  it("has a name of its own in each game", () => {
    expect(["rules", "cat", "hand-me-downs"].every(isExplainedOnce)).toBe(true);
    expect(isExplainedOnce("dog")).toBe(false);
  });
});
