import { rowsFromMarkdown, textFromMarkdown, textProblem } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { describe, expect, it } from "vitest";

const { TEXT, HEADING, SMALL_HEADING, BULLET, NUMBER } = LineKind;

describe("Markdown", () => {
  it("writes a row for each of its lines", () => {
    const markdown = [
      "# Dinner",
      "",
      "Six of us, at **eight**.",
      "### To buy",
      "- Bread",
      "* Butter",
      "  - Salted",
      "1. Starter",
      "2) Main",
      "- [ ] Order the goose",
      "- [x] Book the table",
      "---",
      "\\- not a bullet",
    ];
    const rows = rowsFromMarkdown(markdown.join("\r\n"));
    expect(rows.map(({ kind, text }) => [kind, text])).toEqual([
      [HEADING, "Dinner"],
      [TEXT, "Six of us, at **eight**."],
      [SMALL_HEADING, "To buy"],
      [BULLET, "Bread"],
      [BULLET, "Butter"],
      [BULLET, "Salted"],
      [NUMBER, "Starter"],
      [NUMBER, "Main"],
      ["task", "Order the goose"],
      ["task", "Book the table"],
      [TEXT, "- not a bullet"],
    ]);
    expect(rows.filter(({ done }) => done).map(({ text }) => text)).toEqual(["Book the table"]);
  });

  it("writes nothing for lines with only a mark or nothing", () => {
    expect(rowsFromMarkdown("\n  \n- \n##\n- [ ]\n* * *")).toEqual([]);
  });

  it.each([
    ["2 * 3 [is] <six> & so_on", "2 \\* 3 \\[is\\] \\<six> & so\\_on"],
    ["*so* ***much***", "*so* ***much***"],
    ["***a****b* c", "***a****b* c"],
    ["A 5* hotel, **or* better *than* that", "A 5\\* hotel, \\*\\*or\\* better *than* that"],
    [
      "[Site](https://foyer.example/a) and [mail](mailto:a@foyer.example)",
      "[Site](https://foyer.example/a) and [mail](mailto:a@foyer.example)",
    ],
    ["See [the *blue* scarf](item:one) now", "See [](item:one) now"],
    ["[Run](javascript:run)", "Run"],
  ])("reads %s as a line can store it", (words, text) => {
    expect(textFromMarkdown(words)).toBe(text);
    expect(textProblem(textFromMarkdown(words))).toBeNull();
  });
});
