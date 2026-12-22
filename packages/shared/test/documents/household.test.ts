import {
  defaultMemberColour,
  defaultPaint,
  memberColours,
  mixPaint,
  paintProblem,
} from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";

describe("the household's paint", () => {
  it("starts with a mix that can be made, with each part from 0 to 1", () => {
    expect(paintProblem(defaultPaint)).toBe(null);
    expect(paintProblem({ strength: 0, edges: 1, colours: 0, variety: 1, shuffle: 900 })).toBe(
      null,
    );
    for (const values of [{ strength: -0.1 }, { edges: 1.1 }, { colours: 2 }, { variety: NaN }]) {
      expect(paintProblem({ ...defaultPaint, ...values })).toBe(
        "Each part of the paint is from 0 to 1.",
      );
    }
  });
});

describe("mixPaint", () => {
  it("makes one change with the whole mix, which can be made", () => {
    const mix = { strength: 0.8, edges: 0.1, colours: 0.5, variety: 0, shuffle: 3 };
    expect(mixPaint(mix)).toMatchObject({ case: "paintSet", value: { paint: mix } });
    expect(paintProblem(mix)).toBe(null);
  });
});

describe("a new member's colour", () => {
  it("is the first the fewest others have", () => {
    const [first, second, third] = memberColours;

    expect(defaultMemberColour([])).toBe(first);
    expect(defaultMemberColour([first])).toBe(second);
    expect(defaultMemberColour([second, first])).toBe(third);
    expect(defaultMemberColour([first, second, third])).toBe(first);
  });
});
