import {
  itemMark,
  itemsLinkedIn,
  linkedItem,
  plainText,
  readText,
  type TextRun,
  textLimit,
  textOf,
  textProblem,
  webAddress,
  webMark,
  writeText,
} from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";

const run = (text: string, values: Partial<TextRun> = {}): TextRun => ({
  text,
  bold: false,
  italic: false,
  marks: [],
  ...values,
});

const link = "https://example.com/a";

describe("a line's text", () => {
  it.each<[string, TextRun[]]>([
    ["", []],
    ["Milk", [run("Milk")]],
    ["**Oat** milk", [run("Oat", { bold: true }), run(" milk")]],
    ["*Oat*** milk**", [run("Oat", { italic: true }), run(" milk", { bold: true })]],
    ["***Oat***", [run("Oat", { bold: true, italic: true })]],
    [`[the shop](${link})`, [run("the shop", { marks: [link] })]],
    [
      `See [the **big** shop](${link}).`,
      [
        run("See "),
        run("the ", { marks: [link] }),
        run("big", { bold: true, marks: [link] }),
        run(" shop", { marks: [link] }),
        run("."),
      ],
    ],
    [
      "Ask [](item:1)[](item:2)",
      [run("Ask "), run("", { marks: ["item:1"] }), run("", { marks: ["item:2"] })],
    ],
    [
      `[a [b](${link})](colour:red)`,
      [run("a ", { marks: ["colour:red"] }), run("b", { marks: ["colour:red", link] })],
    ],
    ["2 \\* 3 \\[maybe\\] \\_x\\_ \\`y\\` \\<z> \\~ \\\\", [run("2 * 3 [maybe] _x_ `y` <z> ~ \\")]],
    ["R&D \\&amp; co", [run("R&D &amp; co")]],
  ])("is stored as %j and reads back the same", (text, runs) => {
    expect(readText(text)).toEqual(runs);
    expect(writeText(runs)).toBe(text);
    expect(textProblem(text)).toBe(null);
  });

  it("joins runs that look the same, and leaves out marks that can't be ones", () => {
    const runs = [run("Oat "), run(""), run("milk"), run(" now", { marks: ["no mark"] })];

    expect(writeText(runs)).toBe("Oat milk now");
  });

  it("keeps two links to the same place side by side as one, but never an item's", () => {
    const shop = { marks: [link] };

    expect(writeText([run("the ", shop), run("shop", shop)])).toBe(`[the shop](${link})`);
    expect(writeText([run("", { marks: ["item:1"] }), run("", { marks: ["item:1"] })])).toBe(
      "[](item:1)[](item:1)",
    );
  });

  it("reads anything, even what isn't written as it writes it", () => {
    expect(plainText("a **b [c](nowhere) ] [")).toBe("a b [c](nowhere) ] [");
    expect(plainText("*open")).toBe("open");
    expect(plainText("back\\slash \\")).toBe("back\\slash \\");
  });

  it("has a limit, no line breaks, and nothing unescaped", () => {
    expect(textProblem("a".repeat(textLimit))).toBe(null);
    expect(textProblem("a".repeat(textLimit + 1))).toBe(
      "A line can't be longer than 10,000 characters.",
    );
    expect(textProblem("one\ntwo")).toBe("A line can't hold line breaks.");
    for (const text of ["_a_", "a * b", "**open", "[a](nowhere)", "a <b>"]) {
      expect(textProblem(text)).toBe(
        "A line can only hold bold, italic and marks, with anything else escaped.",
      );
    }
  });

  it("gives its words, without styles or marks, and words as text", () => {
    expect(plainText(`**Pay** [him](${link}) [](item:1)2 \\* 3`)).toBe("Pay him 2 * 3");
    expect(textOf("2 * 3")).toBe("2 \\* 3");
    expect(textOf("")).toBe("");
  });
});

describe("what a text is marked with", () => {
  it("links to web and mail addresses, and nothing else", () => {
    expect(webMark(" HTTPS://example.com/a b(c) ")).toBe("https://example.com/a%20b%28c%29");
    expect(webMark("mailto:sam@example.com")).toBe("mailto:sam@example.com");
    for (const address of ["javascript:alert(1)", "example.com", "https://", "", "file:///a"]) {
      expect(webMark(address)).toBe(null);
    }
    expect(webAddress(link)).toBe(link);
    expect(webAddress("item:1")).toBe(null);
  });

  it("links to items by their id", () => {
    expect(linkedItem(itemMark("1"))).toBe("1");
    expect(linkedItem("item:")).toBe(null);
    expect(linkedItem(link)).toBe(null);
    expect(
      itemsLinkedIn(`[](item:1) **[](item:2)** [a](${link}) [](item:1) \\[\\](item:3)`),
    ).toEqual(["1", "2"]);
  });
});
