import {
  a4Portrait,
  fullPageStep,
  itemStickerSize,
  nextStickerSpot,
  noteHeadRoom,
  noteStickerSize,
  pageMargin,
  type StickerOnPage,
  stickerGap,
  stickerSizeOf,
  stickerSpotOnPage,
  unknownStickerSize,
} from "@foyer/shared";
import { describe, expect, it } from "vitest";

const top = { x: pageMargin, y: pageMargin };
const lastThatFits = a4Portrait.height - pageMargin - itemStickerSize.height;
const writtenToFoot = [{ x: 40, y: 600, width: 300, height: a4Portrait.height - 600 }];
const full = { writing: writtenToFoot };

describe("stickerSizeOf", () => {
  it("gives tasks and events their stickers' size, notes a slip's, and a kind unknown a default size", () => {
    expect(stickerSizeOf("task")).toEqual(itemStickerSize);
    expect(stickerSizeOf("event")).toEqual(itemStickerSize);
    expect(stickerSizeOf("note")).toEqual(noteStickerSize);
    expect(stickerSizeOf(null)).toEqual(unknownStickerSize);
  });
});

describe("nextStickerSpot", () => {
  it("starts at the top-left margin of an empty page", () => {
    expect(nextStickerSpot(a4Portrait, [], "task")).toEqual(top);
  });

  it("goes below the lowest sticker, whatever order they come in", () => {
    const stickers = [
      { x: pageMargin, y: 300, kind: "task" as const },
      { x: pageMargin, y: 400, kind: null },
      { x: pageMargin, y: 100, kind: "task" as const },
    ];

    expect(nextStickerSpot(a4Portrait, stickers, "task")).toEqual({
      x: pageMargin,
      y: 400 + unknownStickerSize.height + stickerGap,
    });
  });

  it("starts no higher than it's told, as below a note's head, and below the lowest sticker", () => {
    expect(nextStickerSpot(a4Portrait, [], "task", { top: noteHeadRoom })).toEqual({
      x: pageMargin,
      y: noteHeadRoom,
    });
    expect(
      nextStickerSpot(a4Portrait, [{ x: pageMargin, y: 20, kind: "task" }], "task", {
        top: noteHeadRoom,
      }),
    ).toEqual({
      x: pageMargin,
      y: noteHeadRoom,
    });
    expect(
      nextStickerSpot(a4Portrait, [{ x: pageMargin, y: 100, kind: "task" }], "task", {
        top: noteHeadRoom,
      }),
    ).toEqual({
      x: pageMargin,
      y: 100 + itemStickerSize.height + stickerGap,
    });
  });

  it("goes below the lowest writing, wherever it is across the page, and the lowest sticker", () => {
    const writing = [
      { x: 300, y: 200, width: 120, height: 40 },
      { x: 40, y: 120, width: 200, height: 30 },
    ];

    expect(nextStickerSpot(a4Portrait, [], "task", { writing })).toEqual({
      x: pageMargin,
      y: 240 + stickerGap,
    });
    expect(
      nextStickerSpot(a4Portrait, [{ x: pageMargin, y: 220, kind: "task" }], "task", { writing }),
    ).toEqual({
      x: pageMargin,
      y: 220 + itemStickerSize.height + stickerGap,
    });
  });

  it("goes below writing in a note's head, and below the head when the writing is higher", () => {
    const top = { top: noteHeadRoom };

    expect(
      nextStickerSpot(a4Portrait, [], "task", {
        ...top,
        writing: [{ x: 300, y: 60, width: 100, height: 50 }],
      }),
    ).toEqual({ x: pageMargin, y: 110 + stickerGap });
    expect(
      nextStickerSpot(a4Portrait, [], "task", {
        ...top,
        writing: [{ x: 300, y: 20, width: 100, height: 30 }],
      }),
    ).toEqual({ x: pageMargin, y: noteHeadRoom });
  });

  it("goes below a note's slip by its own height", () => {
    expect(nextStickerSpot(a4Portrait, [{ x: pageMargin, y: 100, kind: "note" }], "task")).toEqual({
      x: pageMargin,
      y: 100 + noteStickerSize.height + stickerGap,
    });
  });

  it("takes the last spot that fits above the bottom margin, and none below it", () => {
    const above = lastThatFits - stickerGap - itemStickerSize.height;

    expect(
      nextStickerSpot(a4Portrait, [{ x: pageMargin, y: above, kind: "task" }], "task"),
    ).toEqual({
      x: pageMargin,
      y: lastThatFits,
    });
    expect(
      nextStickerSpot(a4Portrait, [{ x: pageMargin, y: lastThatFits, kind: "task" }], "task"),
    ).toBeNull();
  });
});

describe("stickerSpotOnPage", () => {
  it("goes in the next free spot below the last sticker", () => {
    expect(
      stickerSpotOnPage(a4Portrait, [{ x: pageMargin, y: 100, kind: "task" }], "task"),
    ).toEqual({
      x: pageMargin,
      y: 100 + itemStickerSize.height + stickerGap,
    });
  });

  it("goes no higher than it's told", () => {
    expect(stickerSpotOnPage(a4Portrait, [], "note", { top: noteHeadRoom })).toEqual({
      x: pageMargin,
      y: noteHeadRoom,
    });
  });

  it("takes the lowest spot on a page written to its bottom", () => {
    expect(stickerSpotOnPage(a4Portrait, [], "task", { writing: writtenToFoot })).toEqual({
      x: pageMargin,
      y: lastThatFits,
    });
  });

  it("steps each sticker added in turn to a full page right of the last, so each one's edge shows", () => {
    const stickers: StickerOnPage[] = [];
    for (let turn = 0; turn < 3; turn++) {
      stickers.push({ ...stickerSpotOnPage(a4Portrait, stickers, "task", full), kind: "task" });
    }

    expect(stickers.map(({ x, y }) => ({ x, y }))).toEqual([
      { x: pageMargin, y: lastThatFits },
      { x: pageMargin + fullPageStep, y: lastThatFits },
      { x: pageMargin + 2 * fullPageStep, y: lastThatFits },
    ]);
  });

  it("steps past each sticker at the lowest spot it would cover in turn, whatever order they come in", () => {
    const further = pageMargin + 2 * fullPageStep + itemStickerSize.width - 10;
    const stickers = [
      { x: further, y: lastThatFits, kind: "task" as const },
      { x: pageMargin + fullPageStep, y: lastThatFits, kind: "task" as const },
      { x: pageMargin, y: lastThatFits, kind: "task" as const },
    ];

    expect(stickerSpotOnPage(a4Portrait, stickers, "task", full)).toEqual({
      x: further + fullPageStep,
      y: lastThatFits,
    });
  });

  it("steps aside from stickers of every height at the lowest spot, a note's slip and a picture", () => {
    const slip = a4Portrait.height - pageMargin - noteStickerSize.height;
    const stickers = [
      { x: pageMargin, y: slip, kind: "note" as const },
      {
        x: pageMargin + fullPageStep,
        y: a4Portrait.height - pageMargin - 130,
        kind: null,
        height: 130,
      },
    ];

    expect(stickerSpotOnPage(a4Portrait, stickers, "task", full)).toEqual({
      x: pageMargin + 2 * fullPageStep,
      y: lastThatFits,
    });
    expect(stickerSpotOnPage(a4Portrait, stickers.slice(0, 1), "note", full)).toEqual({
      x: pageMargin + fullPageStep,
      y: slip,
    });
  });

  it("steps over no sticker it wouldn't cover at the lowest spot, nor any above it", () => {
    const stickers = [
      { x: pageMargin, y: lastThatFits, kind: "task" as const },
      { x: pageMargin + fullPageStep, y: lastThatFits - 100, kind: "task" as const },
      { x: 340, y: lastThatFits, kind: "task" as const },
    ];

    expect(stickerSpotOnPage(a4Portrait, stickers, "task", full)).toEqual({
      x: pageMargin + fullPageStep,
      y: lastThatFits,
    });
  });

  it("steps no further than the page's width allows, then lies on the last there", () => {
    const furthest = Math.floor(
      (a4Portrait.width - 2 * pageMargin - itemStickerSize.width) / fullPageStep,
    );
    const stickers: StickerOnPage[] = [];
    for (let turn = 0; turn <= furthest + 1; turn++) {
      stickers.push({ ...stickerSpotOnPage(a4Portrait, stickers, "task", full), kind: "task" });
    }
    const last = { x: pageMargin + furthest * fullPageStep, y: lastThatFits };

    expect(stickers.at(-2)).toEqual({ ...last, kind: "task" });
    expect(stickers.at(-1)).toEqual({ ...last, kind: "task" });
    expect(last.x + itemStickerSize.width).toBeLessThanOrEqual(a4Portrait.width - pageMargin);
  });

  it("puts it at the top of a page too short to fit it between the margins", () => {
    const tiny = { width: a4Portrait.width, height: 50 };

    expect(stickerSpotOnPage(tiny, [], "task")).toEqual({ x: pageMargin, y: 0 });
  });
});
