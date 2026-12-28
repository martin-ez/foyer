import { type Slide, squaresAfter, twistNames, yarnOn } from "@foyer/shared";
import { describe, expect, it } from "vitest";
import { explainedTwist, rulesWith, type ShownExplained } from "../src/puzzle/yarn/shown-how";

const named = (explained: readonly ShownExplained[]) => explained.map(({ name }) => name);
const plain = rulesWith(null);

describe("how to play the puzzle", () => {
  it("has the twist of the day last, and none on a day without one", () => {
    expect(plain).toHaveLength(3);
    for (const twist of twistNames) {
      expect(named(rulesWith(twist))).toEqual([...named(plain), explainedTwist(twist).name]);
    }
  });

  it("doesn't say that loose yarn is fine on a day that asks for none", () => {
    const saysLoose = (rules: readonly ShownExplained[]) =>
      rules.slice(0, 3).some(({ says }) => says.includes("loose"));
    expect(saysLoose(plain)).toBe(true);
    expect(saysLoose(rulesWith("pin"))).toBe(true);
    expect(saysLoose(rulesWith("loose"))).toBe(false);
  });

  it("solves each small board that ends as it should", () => {
    const explained = [...plain, ...twistNames.map(explainedTwist)];
    for (const { name, shows } of explained.filter(({ shows }) => shows.endsRight)) {
      const { puzzle, goes } = shows;
      const slides = goes.map(([axis, line, by]): Slide => ({ axis, line, by }));
      expect(yarnOn(puzzle, puzzle.squares).isSolved, name).toBe(false);
      expect(yarnOn(puzzle, squaresAfter(puzzle, slides)).isSolved, name).toBe(true);
    }
  });
});
