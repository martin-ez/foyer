import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { describe, expect, it } from "vitest";
import { estimateTextHeight } from "../src/text/text-height";
import { layOutGroup, measureText } from "../src/text/text-layout";
import { textFonts } from "./text-fonts";

const { Skia, fonts } = textFonts();

function group(width: number): TextGroup {
  return { id: "g", pageId: "item:n", x: 40, y: 40, width } as TextGroup;
}

function blocks(...markdown: string[]): TextBlock[] {
  return markdown.map((each, index) => ({ id: `b${index}`, markdown: each }) as TextBlock);
}

const texts = {
  "a line": blocks("First line"),
  "an empty paragraph": blocks(""),
  "a list under a heading": blocks(
    "# Saturday",
    "Get **oat** milk, *not* the ***dairy*** one",
    "- Bread",
    "  - Sourdough, if they have it, or else a seeded loaf from the market",
    "1. Call the bank",
    "### Later",
  ),
  "a long paragraph": blocks(
    "WIDE CAPITALS AND MMMM WWWW take more room than most text does, and wrap sooner: ".repeat(6),
  ),
};

describe("estimateTextHeight", () => {
  for (const [name, text] of Object.entries(texts)) {
    for (const width of [120, 300]) {
      it(`is at least as tall as ${name} lays out ${width} points wide, and not twice as tall`, () => {
        const laidOut = layOutGroup(Skia, fonts, group(width), text).height;

        const estimate = estimateTextHeight(group(width), text);

        expect(estimate).toBeGreaterThanOrEqual(laidOut);
        expect(estimate).toBeLessThan(laidOut * 2);
      });
    }
  }
});

describe("measureText", () => {
  const text = texts["a list under a heading"];

  it("is as tall as the text lays out in its fonts", () => {
    expect(measureText(Skia, fonts, group(300), text)).toBe(
      layOutGroup(Skia, fonts, group(300), text).height,
    );
  });

  it("is estimated while the fonts haven't loaded", () => {
    expect(measureText(Skia, null, group(300), text)).toBe(estimateTextHeight(group(300), text));
  });

  it("measures a group again once its text changes", () => {
    const measured = group(300);
    const longer = [...text, ...blocks("And one more line at the end")];

    measureText(Skia, fonts, measured, text);

    expect(measureText(Skia, fonts, measured, longer)).toBe(
      layOutGroup(Skia, fonts, measured, longer).height,
    );
    expect(measureText(Skia, fonts, measured, longer)).toBeGreaterThan(
      layOutGroup(Skia, fonts, measured, text).height,
    );
  });
});
