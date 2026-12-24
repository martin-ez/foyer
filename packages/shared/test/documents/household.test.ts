import {
  defaultMemberColour,
  defaultPaint,
  memberColours,
  mixPaint,
  paintProblem,
  wholePaint,
} from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";

describe("the household's paint", () => {
  it("starts with a mix that can be made, with each part from 0 to 1", () => {
    expect(paintProblem(defaultPaint)).toBe(null);
    const furthest = {
      strength: 0,
      edges: 1,
      colours: 0,
      variety: 1,
      grain: 0,
      rims: 1,
      blooms: 0,
    };
    expect(paintProblem({ ...furthest, shuffle: 900 })).toBe(null);
    const wrong = [
      { strength: -0.1 },
      { edges: 1.1 },
      { colours: 2 },
      { variety: NaN },
      { grain: -1 },
      { rims: 1.5 },
      { blooms: NaN },
    ];
    for (const values of wrong) {
      expect(paintProblem({ ...defaultPaint, ...values })).toBe(
        "Each part of the paint is from 0 to 1.",
      );
    }
  });
});

describe("paint from before some of its parts", () => {
  const early = { strength: 0.8, edges: 0.1, colours: 0.5, variety: 0, shuffle: 3 };

  it("has those as a household starts with", () => {
    const { grain, rims, blooms } = defaultPaint;
    expect(wholePaint(early)).toEqual({ ...early, grain, rims, blooms });
  });

  it("keeps those of the mix it replaces", () => {
    const { blooms } = defaultPaint;
    expect(wholePaint(early, { ...early, strength: 0.2, grain: 0, rims: 0.9 })).toEqual({
      ...early,
      grain: 0,
      rims: 0.9,
      blooms,
    });
  });

  it("has its own where it says them, down to none", () => {
    const paint = { ...early, grain: 0, rims: 0.1, blooms: 1 };
    expect(wholePaint(paint, defaultPaint)).toEqual(paint);
  });
});

describe("mixPaint", () => {
  it("makes one change with the whole mix, which can be made", () => {
    const mix = { ...defaultPaint, strength: 0.8, grain: 0, rims: 1, blooms: 0.2, shuffle: 3 };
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
