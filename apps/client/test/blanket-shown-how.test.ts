import {
  blanketTwists,
  isBlanketFinished,
  type LaidCloths,
  laidIfItFits,
  nothingLaid,
  withCloth,
  withCut,
} from "@foyer/shared";
import { describe, expect, it } from "vitest";
import {
  explainedTwist,
  rulesWith,
  type ShownExplained,
  type ShownHow,
} from "../src/puzzle/blanket/shown-how";

const named = (explained: readonly ShownExplained[]) => explained.map(({ name }) => name);
const plain = rulesWith(null);

function stepsOf({ blanket, cut, goes }: ShownHow): LaidCloths[] {
  const steps = [cut > 0 ? withCut(nothingLaid(blanket), cut) : nothingLaid(blanket)];
  for (const [index, { corner }] of goes.entries()) {
    steps.push(withCloth(steps[index] as LaidCloths, index, corner));
  }
  return steps;
}

describe("how to play Blanket", () => {
  it("has the twist of the day last, and none on a day without one", () => {
    expect(plain).toHaveLength(3);
    for (const twist of blanketTwists) {
      expect(named(rulesWith(twist))).toEqual([...named(plain), explainedTwist(twist).name]);
    }
  });

  it("finishes each small board, where every cloth fits", () => {
    for (const { name, shows } of [...plain, ...blanketTwists.map(explainedTwist)]) {
      const steps = stepsOf(shows);
      for (const laid of steps) expect(laidIfItFits(shows.blanket, laid), name).toEqual(laid);
      const finished = steps.map((laid) => isBlanketFinished(shows.blanket, laid));
      expect(finished.indexOf(true), name).toBe(steps.length - 1);
    }
  });
});
