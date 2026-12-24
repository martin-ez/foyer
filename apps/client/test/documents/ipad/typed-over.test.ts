import { describe, expect, it } from "vitest";
import { typedOver } from "../../../src/documents/ipad/typed-over";

const at = (words: string, from = words.length, to = from) => ({ words, from, to });

describe("what's typed while the app changes the words", () => {
  it("is what the field has while the words are those typed over", () => {
    const typed = { words: "Rakes", caret: 5 };
    expect(typedOver(at("Rake"), "Rake", typed)).toEqual(typed);
  });

  it("goes where the caret is once the words are others", () => {
    const typed = { words: "- a", caret: 3 };
    expect(typedOver(at("", 0), "- ", typed)).toEqual({ words: "a", caret: 1 });
  });

  it("goes in the middle of words that changed around it", () => {
    const typed = { words: "bring xmilk", caret: 7 };
    const now = at("Bring the milk", 10);
    expect(typedOver(now, "bring milk", typed)).toEqual({ words: "Bring the xmilk", caret: 11 });
  });

  it("is erased before the caret when it was erased in the field", () => {
    const erased = { words: "Rak", caret: 3 };
    expect(typedOver(at("• Rake"), "Rake", erased)).toEqual({ words: "• Rak", caret: 5 });
    expect(typedOver(at("", 0), "Rake", erased)).toEqual({ words: "", caret: 0 });
  });

  it("replaces what's chosen by then", () => {
    const typed = { words: "Rake x", caret: 6 };
    const now = at("the leaves", 4, 10);
    expect(typedOver(now, "Rake ", typed)).toEqual({ words: "the x", caret: 5 });
  });
});
