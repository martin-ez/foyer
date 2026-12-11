import { describe, expect, it } from "vitest";
import {
  addedQuickly,
  asOneLine,
  changedBetween,
  inSight,
  listedLines,
  pastedLines,
  stickerIntoChip,
  stickerOverLine,
  stickerOverRow,
  stickerWordsIn,
} from "../src/capture/sending";
import { sending, sizes, spacing } from "../src/design/tokens";

const sent = sizes.captureSheet.sent;

describe("where a sent sticker lies", () => {
  it("lifts off the line with its words where the line's were, in the middle of its height", () => {
    const words = { left: 120, top: 600, width: 200, height: 24 };

    const at = stickerOverLine(words);

    expect(at.x + stickerWordsIn).toBe(words.left);
    expect(at.y + sent.height / 2).toBe(words.top + words.height / 2);
  });

  it("lands with its tick over the row's tick", () => {
    const row = { left: 24, top: 80, width: 300, height: 38 };

    const at = stickerOverRow(row);

    expect(at.x + sent.height / 2).toBe(row.left + sizes.row.tick / 2);
    expect(at.y + sent.height / 2).toBe(row.top + spacing.small + sizes.row.tick / 2);
  });

  it("goes into the chip with its middle on the chip's", () => {
    expect(
      stickerIntoChip({ left: 20, top: 700, width: 100, height: 32 }, { width: 60, height: 40 }),
    ).toEqual({ x: 40, y: 696 });
  });
});

describe("inSight", () => {
  const frame = { left: 0, top: 0, width: 400, height: 800 };
  const sheet = { left: 0, top: 600, width: 400, height: 200 };

  it("sees a row wholly in the frame and clear of the capture's sheet", () => {
    expect(inSight({ left: 16, top: 100, width: 360, height: 38 }, frame, sheet)).toBe(true);
    expect(inSight({ left: 16, top: 100, width: 360, height: 38 }, frame, null)).toBe(true);
  });

  it("doesn't see a row under the sheet, partly out of the frame, or with no size", () => {
    expect(inSight({ left: 16, top: 580, width: 360, height: 38 }, frame, sheet)).toBe(false);
    expect(inSight({ left: 16, top: -10, width: 360, height: 38 }, frame, sheet)).toBe(false);
    expect(inSight({ left: 16, top: 790, width: 360, height: 38 }, frame, null)).toBe(false);
    expect(inSight({ left: 16, top: 100, width: 0, height: 0 }, frame, sheet)).toBe(false);
  });
});

describe("addedQuickly", () => {
  it("is quick soon after the last task, and not for the first or after a pause", () => {
    expect(addedQuickly(10_000, 10_000 - sending.quickly + 1)).toBe(true);
    expect(addedQuickly(10_000, null)).toBe(false);
    expect(addedQuickly(10_000, 10_000 - sending.quickly)).toBe(false);
    expect(addedQuickly(10_000, 12_000)).toBe(false);
  });
});

describe("pasted lines", () => {
  it("keeps the lines with words, trimmed, whatever ends them", () => {
    expect(pastedLines("  Milk \r\nEggs\n\n\rBread\n ")).toEqual(["Milk", "Eggs", "Bread"]);
    expect(pastedLines("Milk")).toEqual(["Milk"]);
  });

  it("joins them into one line", () => {
    expect(asOneLine(["Milk", "Eggs"])).toBe("Milk Eggs");
  });

  it("finds what a paste put between what the line held before and after", () => {
    expect(changedBetween("Buy  today", "Buy Milk\nEggs today")).toEqual({
      before: "Buy ",
      between: "Milk\nEggs",
      after: " today",
    });
    expect(changedBetween("", "Milk\nEggs")).toEqual({
      before: "",
      between: "Milk\nEggs",
      after: "",
    });
  });

  it("lists up to three of them, then how many more", () => {
    expect(listedLines(["Milk"])).toBe("“Milk”");
    expect(listedLines(["Milk", "Eggs"])).toBe("“Milk” and “Eggs”");
    expect(listedLines(["Milk", "Eggs", "Bread"])).toBe("“Milk”, “Eggs” and “Bread”");
    expect(listedLines(["Milk", "Eggs", "Bread", "Butter", "Jam"])).toBe(
      "“Milk”, “Eggs”, “Bread” and 2 more",
    );
  });
});
