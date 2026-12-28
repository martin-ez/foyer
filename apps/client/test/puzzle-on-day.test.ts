import { create } from "@bufbuild/protobuf";
import { solvePuzzle } from "@foyer/shared";
import { HandMeDownsSolvedSchema } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { beforeEach, describe, expect, it } from "vitest";
import { howFar, isAmong, rowWords, solvedOn } from "../src/puzzle/on-day";
import { gameAt, gamePageId, puzzlePageId } from "../src/puzzle/puzzle-at";
import { clock, PretendHousehold } from "./pretend-household";

let household: PretendHousehold;
beforeEach(() => {
  household = new PretendHousehold();
});

const { today } = clock;
const untangled = { squares: "012012012", slides: 4 };
const handedDown = {
  handMeDowns: create(HandMeDownsSolvedSchema, { letters: "012", places: "210" }),
};

describe("which games are solved", () => {
  const solvedIn = (id: string, day = today) =>
    (["yarn", "hand-me-downs"] as const).filter((name) =>
      isAmong(solvedOn(household.view, id, day), name),
    );

  it("has every game solved in a day, and none on other days", () => {
    const id = household.puzzle();
    expect(solvedIn(id)).toEqual([]);
    household.make(solvePuzzle(id, today, handedDown, today));
    expect(solvedIn(id)).toEqual(["hand-me-downs"]);
    household.make(solvePuzzle(id, today, untangled, today));
    expect(solvedIn(id)).toEqual(["yarn", "hand-me-downs"]);
    expect(solvedIn(id, "2020-01-01")).toEqual([]);
  });
});

describe("what a game's row says", () => {
  const says = (how: Partial<Parameters<typeof howFar>[0]>) =>
    rowWords(
      { asks: "Untangle the three yarns" },
      howFar({ isSolved: false, isOver: false, isLeft: false, ...how }),
    );

  it("says what a new one asks for, and how far someone is with today's", () => {
    expect(says({})).toBe("Untangle the three yarns");
    expect(says({ isLeft: true })).toBe("Started");
    expect(says({ isSolved: true, isLeft: true })).toBe("Solved");
  });

  it("says whether one of a day that's over was solved", () => {
    expect(says({ isOver: true, isSolved: true })).toBe("Solved");
    expect(says({ isOver: true })).toBe("Not solved");
  });
});

describe("the pages of the games", () => {
  const yarn = { id: "yarn" } as const;
  const another = { id: "hand-me-downs" } as const;

  it("has the only game at the daily puzzle", () => {
    expect(gamePageId([yarn], yarn)).toBe(puzzlePageId);
    expect(gameAt([yarn], puzzlePageId)).toBe(yarn);
    expect(gameAt([yarn], "yarn")).toBeNull();
  });

  it("has a page for each of several, and none at the daily puzzle, which lists them", () => {
    const games = [yarn, another];
    expect(games.map((game) => gameAt(games, gamePageId(games, game)))).toEqual(games);
    expect(gameAt(games, puzzlePageId)).toBeNull();
    expect(gameAt(games, "today")).toBeNull();
  });
});
