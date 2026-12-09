import {
  a4Portrait,
  itemStickerSize,
  nextStickerSpot,
  noteHeadRoom,
  noteStickerSize,
  pageMargin,
  stickerGap,
  stickerSizeOf,
  stickerSpotOnPage,
  unknownStickerSize,
} from "@foyer/shared";
import { describe, expect, it } from "vitest";

const top = { x: pageMargin, y: pageMargin };
const lastThatFits = a4Portrait.height - pageMargin - itemStickerSize.height;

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
      { y: 300, kind: "task" as const },
      { y: 400, kind: null },
      { y: 100, kind: "task" as const },
    ];

    expect(nextStickerSpot(a4Portrait, stickers, "task")).toEqual({
      x: pageMargin,
      y: 400 + unknownStickerSize.height + stickerGap,
    });
  });

  it("starts no higher than it's told, as below a note's head, and below the lowest sticker", () => {
    expect(nextStickerSpot(a4Portrait, [], "task", noteHeadRoom)).toEqual({
      x: pageMargin,
      y: noteHeadRoom,
    });
    expect(nextStickerSpot(a4Portrait, [{ y: 20, kind: "task" }], "task", noteHeadRoom)).toEqual({
      x: pageMargin,
      y: noteHeadRoom,
    });
    expect(nextStickerSpot(a4Portrait, [{ y: 100, kind: "task" }], "task", noteHeadRoom)).toEqual({
      x: pageMargin,
      y: 100 + itemStickerSize.height + stickerGap,
    });
  });

  it("goes below a note's slip by its own height", () => {
    expect(nextStickerSpot(a4Portrait, [{ y: 100, kind: "note" }], "task")).toEqual({
      x: pageMargin,
      y: 100 + noteStickerSize.height + stickerGap,
    });
  });

  it("takes the last spot that fits above the bottom margin, and none below it", () => {
    const above = lastThatFits - stickerGap - itemStickerSize.height;

    expect(nextStickerSpot(a4Portrait, [{ y: above, kind: "task" }], "task")).toEqual({
      x: pageMargin,
      y: lastThatFits,
    });
    expect(nextStickerSpot(a4Portrait, [{ y: lastThatFits, kind: "task" }], "task")).toBeNull();
  });
});

describe("stickerSpotOnPage", () => {
  it("goes in the next free spot below the last sticker", () => {
    expect(stickerSpotOnPage(a4Portrait, [{ y: 100, kind: "task" }], "task")).toEqual({
      x: pageMargin,
      y: 100 + itemStickerSize.height + stickerGap,
    });
  });

  it("goes no higher than it's told", () => {
    expect(stickerSpotOnPage(a4Portrait, [], "note", noteHeadRoom)).toEqual({
      x: pageMargin,
      y: noteHeadRoom,
    });
  });

  it("takes the lowest spot on a full page", () => {
    expect(stickerSpotOnPage(a4Portrait, [{ y: lastThatFits, kind: "task" }], "task")).toEqual({
      x: pageMargin,
      y: lastThatFits,
    });
  });

  it("puts it at the top of a page too short to fit it between the margins", () => {
    const tiny = { width: a4Portrait.width, height: 50 };

    expect(stickerSpotOnPage(tiny, [], "task")).toEqual({ x: pageMargin, y: 0 });
  });
});
