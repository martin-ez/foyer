import { expect, it } from "vitest";
import { joinedNames } from "../../src/documents/household/people";

it("joins names as a sentence would", () => {
  expect(joinedNames([])).toBe("");
  expect(joinedNames(["Ana"])).toBe("Ana");
  expect(joinedNames(["Ana", "Leo"])).toBe("Ana and Leo");
  expect(joinedNames(["You", "Ana", "Leo"])).toBe("You, Ana and Leo");
});
