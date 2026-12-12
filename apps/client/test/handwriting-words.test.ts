import { describe, expect, it } from "vitest";
import {
  addToWord,
  isTap,
  typeAfter,
  type WrittenStroke,
  type WrittenWord,
  wordRead,
} from "../src/ink/handwriting-words";

function stroke(id: string, left: number, right: number, top = 10, bottom = 40): WrittenStroke {
  return { id, left, top, right, bottom };
}

function write(...strokes: WrittenStroke[]): { words: string[][]; open: WrittenWord | null } {
  const words: string[][] = [];
  let open: WrittenWord | null = null;
  for (const each of strokes) {
    const added = addToWord(open, each);
    if (added.finished) words.push([...added.finished.strokeIds]);
    open = added.open;
  }
  return { words, open };
}

describe("addToWord", () => {
  it("starts a word with the first stroke, lying where it lies", () => {
    expect(addToWord(null, stroke("c", 0, 20))).toEqual({
      open: { left: 0, top: 10, right: 20, bottom: 40, strokeIds: ["c"] },
      finished: null,
    });
  });

  it("keeps the letters of a word together across the gaps between them", () => {
    const { words, open } = write(stroke("c", 0, 20), stroke("a", 26, 44), stroke("l", 50, 56));
    expect(words).toEqual([]);
    expect(open).toEqual({ left: 0, top: 10, right: 56, bottom: 40, strokeIds: ["c", "a", "l"] });
  });

  it("finishes a word once a stroke starts the next one, past the space between them", () => {
    const { words, open } = write(stroke("c", 0, 20), stroke("a", 26, 44), stroke("g", 70, 90));
    expect(words).toEqual([["c", "a"]]);
    expect(open?.strokeIds).toEqual(["g"]);
  });

  it("takes a dot or a cross written over a word after its letters", () => {
    const { words, open } = write(
      stroke("t", 0, 10),
      stroke("i", 16, 20),
      stroke("cross", -4, 14, 18, 20),
      stroke("dot", 17, 19, 2, 4),
    );
    expect(words).toEqual([]);
    expect(open?.strokeIds).toEqual(["t", "i", "cross", "dot"]);
  });

  it("measures the space between words by how tall the word is written", () => {
    const small = write(stroke("a", 0, 10, 10, 20), stroke("b", 30, 40, 10, 20));
    expect(small.words).toEqual([["a"]]);
    const tall = write(stroke("a", 0, 10, 0, 80), stroke("b", 30, 40, 0, 80));
    expect(tall.words).toEqual([]);
  });

  it("starts a new word on a stroke written on another line", () => {
    const { words } = write(stroke("a", 0, 20, 10, 40), stroke("b", 0, 20, 90, 120));
    expect(words).toEqual([["a"]]);
  });

  it("starts a new word on a stroke written well before the word", () => {
    const { words } = write(stroke("a", 100, 120), stroke("b", 0, 20));
    expect(words).toEqual([["a"]]);
  });
});

describe("isTap", () => {
  it("takes a dot of ink for a tap", () => {
    expect(isTap({ left: 10, top: 10, right: 14, bottom: 13 })).toBe(true);
  });

  it("takes a stroke longer than a dot for writing", () => {
    expect(isTap({ left: 10, top: 10, right: 30, bottom: 13 })).toBe(false);
    expect(isTap({ left: 10, top: 10, right: 13, bottom: 30 })).toBe(false);
  });
});

describe("wordRead", () => {
  it("gives what was read, without the space around it", () => {
    expect(wordRead(" milk\n")).toBe("milk");
    expect(wordRead("call   Gran")).toBe("call Gran");
  });

  it("gives nothing when nothing was read", () => {
    expect(wordRead(null)).toBeNull();
    expect(wordRead("  ")).toBeNull();
  });
});

describe("typeAfter", () => {
  it("types a word after what's typed, with a space between them", () => {
    expect(typeAfter("Buy", "milk", true)).toBe("Buy milk");
  });

  it("types the first word without a space before it", () => {
    expect(typeAfter("", "Buy", true)).toBe("Buy");
  });

  it("adds no second space after one already typed", () => {
    expect(typeAfter("Buy ", "milk", true)).toBe("Buy milk");
  });

  it("joins words without a space in a field that takes none", () => {
    expect(typeAfter("you@", "example.com", false)).toBe("you@example.com");
  });
});
