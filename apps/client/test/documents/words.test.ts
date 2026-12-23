import { itemMark, textProblem } from "@foyer/shared/documents";
import { describe, expect, it } from "vitest";
import {
  editedTo,
  hasStyle,
  linkTyped,
  movedCaret,
  piecesOf,
  shownCaret,
  shownIn,
  storedCaret,
  withLink,
  withStyle,
} from "../../src/documents/writing/words";

const manual = "019b3c5e-0000-7000-8000-000000000001";
const link = `[](${itemMark(manual)})`;
const nameOf = () => "House manual";
const pieces = (text: string) => piecesOf(text, nameOf);

const typed = (text: string, after: string) => {
  const caret = after.indexOf("|");
  return editedTo(pieces(text), after.replace("|", ""), caret);
};

describe("the words someone sees", () => {
  it("leaves out how they're stored, and names what they link to", () => {
    expect(shownIn(pieces(`**Bold** and \\*stars\\* in ${link}.`))).toBe(
      "Bold and *stars* in House manual.",
    );
  });
});

describe("typing", () => {
  it.each<[string, string, string, string]>([
    ["in plain words", "Buy milk", "Buy oat| milk", "Buy oat milk"],
    ["at the start", "milk", "Buy |milk", "Buy milk"],
    ["at the start of bold words", "**milk**", "Buy |milk", "Buy **milk**"],
    ["in bold words", "**milk**", "mi|k", "**mik**"],
    ["after bold words", "**milk**", "milk now|", "**milk now**"],
    ["over a stretch of two styles", "a **b** c", "a x|c", "a **x**c"],
    ["what would be stored as a style", "2 3", "2 *|3", "2 \\*3"],
    ["everything away", "**milk**", "|", ""],
    ["a letter the same as the one before", "ball", "balll|", "balll"],
  ])("%s", (_, text, after, stored) => {
    const edited = typed(text, after);
    expect(edited).toEqual({ text: stored, caret: after.indexOf("|") });
    expect(textProblem(edited.text)).toBeNull();
  });

  it("keeps a link whole, or takes it away whole", () => {
    const text = `See ${link} first`;
    expect(typed(text, "See House manual and| first").text).toBe(`See ${link} and first`);
    expect(typed(text, "See it, |House manual first").text).toBe(`See it, ${link} first`);
    expect(typed(text, "See House manua| first")).toEqual({ text: "See  first", caret: 4 });
    expect(typed(text, "See House xx| manual first").text).toBe(`See ${link} xx first`);
    expect(typed(text, "See| first").text).toBe("See first");
  });
});

describe("styles", () => {
  it("turns on over all the words, and off once they all have it", () => {
    expect(withStyle(pieces("Buy oat milk"), 4, 7, "bold")).toBe("Buy **oat** milk");
    expect(withStyle(pieces("Buy **oat** milk"), 4, 12, "bold")).toBe("Buy **oat milk**");
    expect(withStyle(pieces("Buy **oat milk**"), 4, 7, "bold")).toBe("Buy oat** milk**");
    expect(withStyle(pieces("**oat**"), 0, 3, "italic")).toBe("***oat***");
    expect(hasStyle(pieces("**oat** milk"), 0, 3, "bold")).toBe(true);
    expect(hasStyle(pieces("**oat** milk"), 0, 5, "bold")).toBe(false);
    expect(hasStyle(pieces(link), 0, 5, "bold")).toBe(false);
  });
});

describe("where the caret is", () => {
  const text = `**Bold** \\*and\\* 🎄 ${link} end`;
  const shown = shownIn(pieces(text));

  it("is the same place in the stored text and back", () => {
    const inLink = shown.indexOf("House");
    for (let at = 0; at <= shown.length; at += 1) {
      const splitsLetter = /[\uDC00-\uDFFF]/.test(shown.charAt(at));
      if (splitsLetter || (at > inLink && at < inLink + "House manual".length)) continue;
      expect(shownCaret(text, storedCaret(pieces(text), at), nameOf), `at ${at}`).toBe(at);
    }
  });

  it("counts whole characters, with what's between the words and the start", () => {
    expect(storedCaret(pieces("**Bold** now"), 4)).toBe(6);
    expect(storedCaret(pieces("🎄 tree"), 3)).toBe(2);
    expect(shownCaret("Short", 40, nameOf)).toBe(5);
  });

  it("moves with the words around it", () => {
    expect(movedCaret("Buy milk", "Buy oat milk", 8)).toBe(12);
    expect(movedCaret("Buy milk", "Buy milk now", 3)).toBe(3);
    expect(movedCaret("Buy oat milk", "Buy milk", 6)).toBe(4);
  });
});

describe("a link someone types", () => {
  const typedAt = (words: string) => linkTyped(pieces(words), shownIn(pieces(words)).length);

  it("is what follows an @ that starts a word, up to the caret", () => {
    expect(typedAt("See @")).toEqual({ typed: "", from: 4 });
    expect(typedAt("See @house man")).toEqual({ typed: "house man", from: 4 });
    expect(linkTyped(pieces("@house now"), 6)).toEqual({ typed: "house", from: 0 });
  });

  it("isn't an address, an @ by itself, nor anything too long for a name", () => {
    expect(typedAt("ana@home")).toBeNull();
    expect(typedAt("Meet @ the station")).toBeNull();
    expect(typedAt("See @and then a lot more words")).toBeNull();
    expect(typedAt(`See @a ${link}`)).toBeNull();
  });

  it("takes the place of what was typed for it, with one space after", () => {
    const text = "**See** @hou";
    const linked = withLink(pieces(text), { from: 4, to: 8 }, manual, nameOf);
    expect(linked).toEqual({ text: `**See** ${link} `, caret: 17 });
    expect(withLink(pieces("@hou now"), { from: 0, to: 4 }, manual, nameOf)).toEqual({
      text: `${link} now`,
      caret: 13,
    });
  });
});
