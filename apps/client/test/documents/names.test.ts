import { describe, expect, it } from "vitest";
import { fitNames } from "../../src/documents/frame/names";

const fitting = (names: string[], room: number) =>
  fitNames(names, { room, gap: 2, fold: 3, widthOf: (name) => name.length });

describe("fitNames", () => {
  it("shows every name while they fit", () => {
    expect(fitting(["Today", "Goose", "Tin"], 17)).toEqual({
      first: "Today",
      folded: [],
      last: ["Goose", "Tin"],
    });
  });

  it("folds the names after the first until the rest fit", () => {
    expect(fitting(["Home", "Christmas", "Dinner menu", "Goose"], 16)).toEqual({
      first: "Home",
      folded: ["Christmas", "Dinner menu"],
      last: ["Goose"],
    });
  });

  it("keeps the first and the last name however little room there is", () => {
    expect(fitting(["Christmas", "Dinner menu", "Roast goose"], 5)).toEqual({
      first: "Christmas",
      folded: ["Dinner menu"],
      last: ["Roast goose"],
    });
    expect(fitting(["Christmas", "Roast goose"], 5).folded).toEqual([]);
  });

  it("has nothing to show without names", () => {
    expect(fitting([], 100)).toEqual({ first: null, folded: [], last: [] });
  });
});
