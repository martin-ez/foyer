import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";
import { PuzzleSolvedSchema } from "../src/gen/foyer/documents/v1/item_pb";
import { gamesSolved, isExplainedOnce, solvedProblem, withSolved } from "../src/puzzle-games";

const solved = (games: MessageInitShape<typeof PuzzleSolvedSchema>) =>
  create(PuzzleSolvedSchema, games);

const yarn = { squares: "012012012", slides: 3 };
const handMeDowns = { letters: "102", places: "013" };
const blanket = { columns: "01201", rows: "10021", cut: 0 };

describe("the games solved in a day", () => {
  it("are those with a board", () => {
    expect(gamesSolved(solved({}))).toEqual([]);
    expect(gamesSolved(solved(yarn))).toEqual(["yarn"]);
    expect(gamesSolved(solved({ handMeDowns }))).toEqual(["hand-me-downs"]);
    expect(gamesSolved(solved({ blanket }))).toEqual(["blanket"]);
    expect(gamesSolved(solved({ ...yarn, handMeDowns, blanket }))).toEqual([
      "yarn",
      "hand-me-downs",
      "blanket",
    ]);
  });

  it("grow by each other game, in either order", () => {
    const both = solved({ ...yarn, handMeDowns });

    expect(withSolved(solved(yarn), solved({ handMeDowns }))).toEqual(both);
    expect(withSolved(solved({ handMeDowns }), solved(yarn))).toEqual(both);

    const all = solved({ ...yarn, handMeDowns, blanket });
    expect(withSolved(both, solved({ blanket }))).toEqual(all);
    expect(withSolved(solved({ handMeDowns, blanket }), solved(yarn))).toEqual(all);
  });

  it("stay as they were when the game is there already", () => {
    const day = solved({ ...yarn, handMeDowns, blanket });

    expect(withSolved(day, solved({ squares: "210210210", slides: 9 }))).toBe(day);
    expect(withSolved(day, solved({ handMeDowns: { letters: "000", places: "000" } }))).toBe(day);
    expect(withSolved(day, solved({ blanket: { ...blanket, rows: "00000" } }))).toBe(day);
  });
});

describe("a solved game", () => {
  it("comes by itself, with a board of its own", () => {
    expect(solvedProblem(solved(yarn))).toBeNull();
    expect(solvedProblem(solved({ handMeDowns }))).toBeNull();
    expect(solvedProblem(solved({ blanket }))).toBeNull();
    expect(solvedProblem(solved({}))).not.toBeNull();
    expect(solvedProblem(solved({ ...yarn, handMeDowns }))).not.toBeNull();
    expect(solvedProblem(solved({ slides: 3, handMeDowns }))).not.toBeNull();
    expect(solvedProblem(solved({ ...yarn, blanket }))).not.toBeNull();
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

  it.each([
    ["01201", "10021", 0, true],
    ["01201234", "10021400", 5, true],
    ["0120", "1002", 0, false],
    ["012012340", "100214000", 0, false],
    ["01201", "100214", 0, false],
    ["01205", "10021", 0, false],
    ["01201", "1002a", 0, false],
    ["", "", 0, false],
    ["01201", "10021", 6, false],
  ])(
    "of Blanket with the columns %s, the rows %s and a cut at %i can be kept: %s",
    (columns, rows, cut, canBe) => {
      const problem = solvedProblem(solved({ blanket: { columns, rows, cut } }));

      expect(problem === null).toBe(canBe);
    },
  );
});

describe("what's explained once", () => {
  it("has a name of its own in each game", () => {
    const names = ["rules", "cat", "hand-me-downs", "blanket", "blanket-cat", "blanket-ribbon"];
    expect([...names, "blanket-scissors"].every(isExplainedOnce)).toBe(true);
    expect(["dog", "ribbon", "blanket-dog"].some(isExplainedOnce)).toBe(false);
  });
});
