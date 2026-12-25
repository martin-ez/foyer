import { describe, expect, it } from "vitest";
import {
  askedIn,
  bestFirst,
  type FoundBy,
  foldWords,
  inDocument,
  onOneLine,
  placeOfWords,
} from "../src";

describe("askedIn", () => {
  it("gives what was typed without spare spaces, and as it's looked for", () => {
    expect(askedIn("  Médico \n de  Ana ")).toEqual({
      words: "Médico de Ana",
      folded: "medico de ana",
    });
  });

  it("gives nothing for fewer than two letters", () => {
    expect(askedIn(" a ")).toBeNull();
    expect(askedIn("")).toBeNull();
    expect(askedIn("tv")).toEqual({ words: "tv", folded: "tv" });
  });

  it("keeps the first 200 characters", () => {
    expect(askedIn(`${"🐈".repeat(200)}dog`)?.words).toBe("🐈".repeat(200));
  });
});

describe("foldWords", () => {
  it("takes away accents and capitals", () => {
    expect(foldWords("Ñandú ÉL")).toBe("nandu el");
  });

  it("takes curly quotes for the straight ones a keyboard types", () => {
    expect(foldWords("Ana’s “big” ‘do’")).toBe("ana's \"big\" 'do'");
  });
});

describe("onOneLine", () => {
  it("lets a search find what goes from a line to the next", () => {
    const words = foldWords(onOneLine("Lee Valley\nElectrical\nTOTAL"));
    expect(placeOfWords(words, "valley electrical")).toEqual({ at: 4, rank: 1 });
  });
});

describe("placeOfWords", () => {
  it.each([
    ["car wash", { at: 0, rank: 0 }],
    ["the car", { at: 4, rank: 1 }],
    ["scar, car", { at: 6, rank: 1 }],
    ["oscar", { at: 2, rank: 2 }],
    ["train", null],
  ])("finds “car” in “%s”", (words, place) => {
    expect(placeOfWords(words, "car")).toEqual(place);
  });

  it("doesn't look for two letters inside a word", () => {
    expect(placeOfWords("autumn", "um")).toBeNull();
    expect(placeOfWords("an um", "um")).toEqual({ at: 3, rank: 1 });
  });
});

describe("bestFirst", () => {
  const found = (name: string, by: Partial<FoundBy>) => ({
    name,
    words: null,
    picked: null,
    closeness: Number.NEGATIVE_INFINITY,
    done: false,
    archived: false,
    ...by,
  });
  const namesOf = (list: ReturnType<typeof found>[]) => bestFirst(list).map(({ name }) => name);

  it("lists names with the words, then picks, documents with the words, and what's close", () => {
    expect(
      namesOf([
        found("close", { closeness: 0.1 }),
        found("closer", { closeness: 0.3 }),
        found("says it", { words: inDocument, closeness: 0.9 }),
        found("second pick", { picked: 1, words: inDocument }),
        found("first pick", { picked: 0 }),
        found("named inside", { words: 2 }),
        found("named", { words: 0, picked: 2 }),
        found("space", { words: -1 }),
      ]),
    ).toEqual([
      "space",
      "named",
      "named inside",
      "first pick",
      "second pick",
      "says it",
      "closer",
      "close",
    ]);
  });

  it("puts what's done after the rest, and what's archived last", () => {
    expect(
      namesOf([
        found("archived", { words: 0, archived: true, done: true }),
        found("done", { words: 0, done: true }),
        found("open", { closeness: 0 }),
      ]),
    ).toEqual(["open", "done", "archived"]);
  });

  it("leaves out what's only far away, and keeps the order of what's as good", () => {
    expect(
      namesOf([
        found("far", { closeness: -0.01 }),
        found("one", { words: 1 }),
        found("other", { words: 1 }),
      ]),
    ).toEqual(["one", "other"]);
  });
});
