import { beforeEach, describe, expect, it, vi } from "vitest";
import { boxAt, placeIn } from "../../../src/documents/writing/caret-place";

const letterWide = 10;

vi.mock("../../../modules/documents", () => ({
  placeInWords: (words: string, _: unknown, width: number, { x, y }: { x: number; y: number }) =>
    Math.min(words.length, Math.floor(y / 20) * (width / letterWide) + Math.round(x / letterWide)),
  caretInWords: (_: string, { line }: { line: number }, width: number, place: number) => ({
    x: (place * letterWide) % width,
    y: Math.floor((place * letterWide) / width) * line,
    height: line,
  }),
}));
vi.mock("react-native", () => ({ StyleSheet: { flatten: (style: unknown) => style } }));

class Box {
  constructor(
    readonly left: number,
    readonly top: number,
    readonly width: number,
    readonly height: number,
  ) {}
}

type View = { tagName: string; children: View[] };

const box = new Box(50, 200, 100, 40);
const drawn = {
  tagName: "RN:Paragraph",
  children: [],
  textContent: "Rake the leaves",
  getBoundingClientRect: () => box,
  __internalInstanceHandle: {
    stateNode: { canonical: { currentProps: { style: { lineHeight: 20 } } } },
  },
};
const around = (...children: View[]) =>
  ({ tagName: "RN:View", children, getBoundingClientRect: () => box }) as unknown as HTMLElement;

beforeEach(() => {
  vi.stubGlobal("DOMRect", Box);
});

describe("a place in words the iPad drew", () => {
  it("is found from a point of the screen, however deep the words are", () => {
    const row = around(around() as unknown as View, around(drawn) as unknown as View);
    expect(placeIn(row, 81, 205)).toBe(3);
    expect(placeIn(row, 61, 225)).toBe(11);
  });

  it("has its caret on the screen", () => {
    expect(boxAt(around(drawn), 12)).toEqual(new Box(70, 220, 0, 20));
  });

  it("is the start of a view without words, as tall as it", () => {
    expect(placeIn(around(), 81, 205)).toBe(0);
    expect(boxAt(around(), 0)).toEqual(box);
  });
});
