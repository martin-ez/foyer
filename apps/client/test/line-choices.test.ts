import { describe, expect, it } from "vitest";
import {
  choicesFor,
  kindName,
  kindsOf,
  type LineChoice,
  type LineExtra,
  nextKind,
  slashQuery,
} from "../src/text/line-choices";
import type { LineKind } from "../src/text/lines";

const allKinds: LineKind[] = [
  "paragraph",
  "heading1",
  "heading2",
  "heading3",
  "task",
  "bulleted",
  "numbered",
];

const stick: LineExtra = { name: "Stick something", picture: "sticker", act: () => {} };

function names(choices: readonly LineChoice[]): string[] {
  return choices.map((choice) => ("kind" in choice ? choice.kind.name : choice.extra.name));
}

describe("kindsOf", () => {
  it("lists the kinds a place takes in the menu's order, with their marks and Markdown", () => {
    expect(kindsOf(allKinds).map(({ name, mark, start }) => [name, mark, start])).toEqual([
      ["Text", "Aa", ""],
      ["Heading 1", "H1", "#"],
      ["Heading 2", "H2", "##"],
      ["Heading 3", "H3", "###"],
      ["Task", "○", "[ ]"],
      ["Bulleted list", "•", "-"],
      ["Numbered list", "1.", "1."],
    ]);
    expect(kindsOf(["numbered", "paragraph"]).map(({ kind }) => kind)).toEqual([
      "paragraph",
      "numbered",
    ]);
  });

  it("names each kind", () => {
    expect(kindName("paragraph")).toBe("Text");
    expect(kindName("heading2")).toBe("Heading 2");
    expect(kindName("task")).toBe("Task");
  });
});

describe("choicesFor", () => {
  it("lists every kind the place takes, then what it offers besides", () => {
    expect(names(choicesFor(["paragraph", "heading1", "bulleted"], [stick]))).toEqual([
      "Text",
      "Heading 1",
      "Bulleted list",
      "Stick something",
    ]);
  });

  it("keeps the choices a word of whose name starts with what's asked, in any case", () => {
    expect(names(choicesFor(allKinds, [stick], "he"))).toEqual([
      "Heading 1",
      "Heading 2",
      "Heading 3",
    ]);
    expect(names(choicesFor(allKinds, [stick], "LIST"))).toEqual([
      "Bulleted list",
      "Numbered list",
    ]);
    expect(names(choicesFor(allKinds, [stick], "some"))).toEqual(["Stick something"]);
    expect(names(choicesFor(allKinds, [stick], " ta"))).toEqual(["Task"]);
  });

  it("keeps the kinds whose mark or Markdown starts with what's asked", () => {
    expect(names(choicesFor(allKinds, [], "h2"))).toEqual(["Heading 2"]);
    expect(names(choicesFor(allKinds, [], "##"))).toEqual(["Heading 2", "Heading 3"]);
    expect(names(choicesFor(allKinds, [], "1."))).toEqual(["Numbered list"]);
  });

  it("keeps nothing when nothing is asked for that way", () => {
    expect(choicesFor(allKinds, [stick], "xyz")).toEqual([]);
    expect(choicesFor(allKinds, [], "ext")).toEqual([]);
  });
});

describe("slashQuery", () => {
  it("reads what's typed after a / that starts the line", () => {
    expect(slashQuery("/")).toBe("");
    expect(slashQuery("/he")).toBe("he");
    expect(slashQuery("/heading 2")).toBe("heading 2");
  });

  it("reads nothing from a line that doesn't start with a /", () => {
    expect(slashQuery("")).toBe(null);
    expect(slashQuery("a/b")).toBe(null);
    expect(slashQuery(" /he")).toBe(null);
  });
});

describe("nextKind", () => {
  it("steps from text through each heading, smaller each time, and back to text", () => {
    expect(nextKind("paragraph", allKinds)).toBe("heading1");
    expect(nextKind("heading1", allKinds)).toBe("heading2");
    expect(nextKind("heading2", allKinds)).toBe("heading3");
    expect(nextKind("heading3", allKinds)).toBe("paragraph");
  });

  it("turns any other kind into text", () => {
    expect(nextKind("task", allKinds)).toBe("paragraph");
    expect(nextKind("bulleted", allKinds)).toBe("paragraph");
  });

  it("steps only through the kinds the place takes", () => {
    expect(nextKind("paragraph", ["paragraph", "heading2"])).toBe("heading2");
    expect(nextKind("heading2", ["paragraph", "heading2"])).toBe("paragraph");
  });
});
