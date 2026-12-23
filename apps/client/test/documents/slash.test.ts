import { describe, expect, it } from "vitest";
import { slashChoices, slashWord } from "../../src/documents/writing/slash";

describe("slashWord", () => {
  it.each([
    ["/", ""],
    ["/small h", "small h"],
    ["/Task", "Task"],
  ])("is what's typed after a slash that starts the line: %j", (text, word) => {
    expect(slashWord(text)).toBe(word);
  });

  it.each(["", "and/or", "/ 24 of them", "/home/user", "/a word that goes on and on"])(
    "is nothing in %j",
    (text) => {
      expect(slashWord(text)).toBeNull();
    },
  );
});

describe("slashChoices", () => {
  const names = (typed: string, isTask = false) =>
    slashChoices(typed, isTask).map(({ name }) => name);

  it("offers everything the line isn't yet", () => {
    const others = ["Picture", "Heading", "Small heading", "Bullets", "Numbers"];
    expect(names("")).toEqual(["Task", ...others]);
    expect(names("", true)).toEqual(["Text", ...others]);
  });

  it("offers only kinds of words where only words go", () => {
    const kinds = slashChoices("", false, true).map(({ name }) => name);
    expect(kinds).toEqual(["Heading", "Small heading", "Bullets", "Numbers"]);
  });

  it("narrows to those with a word that starts with what's typed", () => {
    expect(names("hea")).toEqual(["Heading", "Small heading"]);
    expect(names("ding")).toEqual([]);
  });
});
