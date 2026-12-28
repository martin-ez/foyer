import { describe, expect, it } from "vitest";
import { coloursIn, type Hue } from "../src/design/colours";
import { strongestUnderWords } from "../src/design/paint-under-words";

const inTheLight = (hue: Hue) =>
  strongestUnderWords(hue, { colours: coloursIn(false), dark: false });
const inTheDark = (hue: Hue) => strongestUnderWords(hue, { colours: coloursIn(true), dark: true });
const hues = Object.keys(coloursIn(false).hues) as Hue[];

describe("strongestUnderWords", () => {
  it.each(hues)("leaves enough of %s to see, in the light and in the dark", (hue) => {
    for (const strongest of [inTheLight(hue), inTheDark(hue)]) {
      expect(strongest).toBeGreaterThan(0.35);
      expect(strongest).toBeLessThanOrEqual(1);
    }
  });

  it("holds deep pigments back in the light, and leaves pale ones as they are", () => {
    expect(inTheLight("plum")).toBeLessThan(0.75);
    expect(inTheLight("moss")).toBeLessThan(0.85);
    expect(inTheLight("ochre")).toBe(1);
  });

  it("holds pale pigments back in the dark, where paint lightens the paper", () => {
    expect(inTheDark("ochre")).toBeLessThan(0.6);
    expect(inTheDark("ochre")).toBeLessThan(inTheDark("plum"));
  });

  it("leaves less paint under words that stand out less", () => {
    const { paper, ink, strong } = coloursIn(false);
    const under = (words: string) =>
      strongestUnderWords("plum", { colours: { paper, ink: words }, dark: false });
    expect(under(strong)).toBeLessThan(under(ink));
  });
});
