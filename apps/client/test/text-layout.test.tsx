import { a4Portrait, readBlockMarkdown } from "@foyer/shared";
import type { TextBlock, TextGroup } from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { describe, expect, it } from "vitest";
import { blockLooks, pageText } from "../src/design/tokens";
import { notebookRuling } from "../src/page/notebook-ruling";
import { PageDrawing } from "../src/page/page-drawing";
import { StackedDrawing } from "../src/page/stacked-drawing";
import { hasEmoji, layOutGroup } from "../src/text/text-layout";
import { expectToMatchGoldenImage } from "./golden-image";
import { textFonts } from "./text-fonts";

const { indentStep, markerWidth, row, lift } = pageText;

const { Skia, fonts } = textFonts();

function group(id: string, values: Partial<TextGroup> = {}): TextGroup {
  return { id, pageId: "day:2026-11-21", x: 40, y: 40, width: 300, ...values } as TextGroup;
}

function blocks(...markdown: string[]): TextBlock[] {
  return markdown.map((each, index) => ({ id: `b${index}`, markdown: each }) as TextBlock);
}

const shopping = blocks(
  "# Saturday",
  "Get **oat** milk, *not* the ***dairy*** one 🧺",
  "- Bread",
  "  - Sourdough, if they have it, or else a seeded loaf from the market",
  "1. Call the bank",
  "1. Book the plumber 🔧",
  "### Later",
);

describe("layOutGroup", () => {
  it("stacks blocks from the group's top, each right below the last, in whole rows", () => {
    const laidOut = layOutGroup(Skia, fonts, group("g"), shopping);
    let bottom = 0;
    for (const block of laidOut.blocks) {
      expect(block.top).toBe(bottom);
      expect(block.height % row).toBe(0);
      bottom = block.top + block.height;
    }
    expect(laidOut.height).toBe(bottom);
    expect(laidOut.text).toContain("• Sourdough");
  });

  it("gives a line of text a row, and a line of a first or second heading two", () => {
    const laidOut = layOutGroup(
      Skia,
      fonts,
      group("g"),
      blocks("# One", "## Two", "### Three", "Text", "- Item", "1. First"),
    );
    expect(laidOut.blocks.map(({ height }) => height / row)).toEqual([2, 2, 1, 1, 1, 1]);
  });

  it("sets every line's baseline just above the guide at the foot of its rows, wrapped or not", () => {
    const text = [...shopping, ...blocks("## Notes on the weekend's plans, which run long")];
    const laidOut = layOutGroup(Skia, fonts, group("g", { width: 160 }), text);
    laidOut.blocks.forEach((block, index) => {
      const { kind } = readBlockMarkdown(text[index]?.markdown ?? "");
      const { size, rows } = blockLooks[kind];
      const lines = block.paragraph.getLineMetrics();
      expect(lines.length).toBe(block.height / (rows * row));
      lines.forEach((line, number) => {
        const guide = block.top + (number + 1) * rows * row;
        expect(block.top + block.drop + line.baseline).toBeCloseTo(guide - lift * size, 3);
      });
      const marker = block.marker?.getLineMetrics()[0];
      if (marker) expect(marker.baseline).toBeCloseTo(lines[0]?.baseline ?? 0, 3);
    });
  });

  it("indents list items by their level, with room for their marker", () => {
    const laidOut = layOutGroup(Skia, fonts, group("g"), shopping);
    expect(laidOut.blocks.map(({ left }) => left)).toEqual([
      0,
      0,
      markerWidth,
      indentStep + markerWidth,
      markerWidth,
      markerWidth,
      0,
    ]);
    expect(laidOut.blocks[3]?.width).toBe(300 - indentStep - markerWidth);
  });

  it("wraps text within the group's width, so a narrower group is taller", () => {
    const wide = layOutGroup(Skia, fonts, group("g", { width: 400 }), shopping);
    const narrow = layOutGroup(Skia, fonts, group("g", { width: 160 }), shopping);
    expect(narrow.height).toBeGreaterThan(wide.height);
  });

  it("gives an empty block a row", () => {
    const laidOut = layOutGroup(Skia, fonts, group("g"), blocks(""));
    expect(laidOut.height).toBe(row);
  });

  it("keeps a line with an emoji a row tall", () => {
    const laidOut = layOutGroup(Skia, fonts, group("g"), blocks("Basket 🧺"));
    expect(laidOut.height).toBe(row);
  });
});

describe("hasEmoji", () => {
  it("finds emoji, and only emoji", () => {
    expect(hasEmoji("Basket 🧺")).toBe(true);
    expect(hasEmoji("Café, 1–2 × 3")).toBe(false);
  });
});

describe("StackedDrawing of text", () => {
  const size = { width: Math.ceil(a4Portrait.width), height: Math.ceil(a4Portrait.height) };

  it("draws a page's text groups in their fonts, with emoji in colour, marking one cut off at the bottom", async () => {
    const groups = [
      layOutGroup(Skia, fonts, group("a"), shopping),
      layOutGroup(
        Skia,
        fonts,
        group("b", { x: 340, y: 60, width: 200 }),
        blocks("## Notes", "Short"),
      ),
      layOutGroup(
        Skia,
        fonts,
        group("c", { x: 60, y: 805, width: 240 }),
        blocks(
          "A long paragraph near the bottom of the page, which runs past its edge and is cut off there.",
        ),
      ),
    ];
    const drawing = (
      <PageDrawing size={a4Portrait}>
        <StackedDrawing skia={Skia} drawn={groups.map((text) => ({ text }))} page={a4Portrait} />
      </PageDrawing>
    );
    await expectToMatchGoldenImage("day-page-text", drawing, size);
  });

  it("sets a note's text on its lined guides, from margin to margin", async () => {
    const size = { width: Math.ceil(a4Portrait.width), height: 260 };
    const note = layOutGroup(
      Skia,
      fonts,
      group("note", { pageId: "item:n", x: 36, y: 96, width: a4Portrait.width - 72 }),
      blocks(
        "# Seed swap",
        "Saturday 12 December, at the church hall, from 10 till 12. Bring seeds in labelled envelopes; there are tables, and tea.",
        "",
        "## To bring",
        "- tomato seeds, the cherry ones",
        "  - basil and chives",
        "1. envelopes and a pen 🧺",
        "### Later",
      ),
    );
    const drawing = (
      <PageDrawing size={a4Portrait} ruling={notebookRuling("lines", a4Portrait)}>
        <StackedDrawing skia={Skia} drawn={[{ text: note }]} page={a4Portrait} />
      </PageDrawing>
    );
    await expectToMatchGoldenImage("note-text-on-guides", drawing, size);
  });

  it("draws the groups of pages shown in boxes within them, cut off at the boxes' edges", async () => {
    const size = { width: 310, height: 170 };
    const tuesday = { x: 10, y: 10, width: 140, height: 150 };
    const wednesday = { x: 160, y: 10, width: 140, height: 150 };
    const groups = [
      {
        ...layOutGroup(
          Skia,
          fonts,
          group("past its column", { x: 10, y: 10, width: 200 }),
          blocks("# Pick up Ana", "Bring the cake and the candles"),
        ),
        box: tuesday,
      },
      {
        ...layOutGroup(
          Skia,
          fonts,
          group("in its column", { x: 10, y: 20, width: 110 }),
          blocks("- Bins out", "- Post the cards"),
        ),
        box: wednesday,
      },
      {
        ...layOutGroup(
          Skia,
          fonts,
          group("past its bottom", { x: 10, y: 110, width: 110 }),
          blocks("A note low in the column that runs past its bottom"),
        ),
        box: wednesday,
      },
    ];
    const drawing = (
      <PageDrawing
        size={size}
        ruling={{ sheets: [tuesday, wednesday], lines: [], guides: [], margins: [] }}
      >
        <StackedDrawing
          skia={Skia}
          drawn={groups.map(({ box, ...text }) => ({ text, box }))}
          page={size}
        />
      </PageDrawing>
    );
    await expectToMatchGoldenImage("text-in-boxes", drawing, size);
  });
});
