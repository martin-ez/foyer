import { create } from "@bufbuild/protobuf";
import { timestampFromMs } from "@bufbuild/protobuf/wkt";
import {
  a4Portrait,
  calendarStickerSize,
  dayColumn,
  itemPageId,
  itemStickerSize,
  noteHeadRoom,
  noteStickerSize,
  pageMargin,
  stickerGap,
  unknownStickerSize,
} from "@foyer/shared";
import { PageKind, PageSchema } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { StickerKind, StickerSchema } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { describe, expect, it } from "vitest";
import { sizes } from "../src/design/tokens";
import {
  keepOnPage,
  type LyingSticker,
  spotOnPage,
  stickerSize,
  stickersOn,
  ticksUnderStickers,
} from "../src/page/sticker-layout";

const firstPage = itemPageId("019a8f4e-5c00-7000-8000-0000000000c1");

function sticker(id: string, fields: { y?: number; placedAt?: number; pageId?: string } = {}) {
  const { placedAt = 0, pageId = firstPage, y = pageMargin } = fields;
  return create(StickerSchema, {
    id,
    pageId,
    x: pageMargin,
    y,
    kind: StickerKind.TASK,
    placedAt: timestampFromMs(placedAt),
  });
}

describe("stickerSize", () => {
  it("gives each kind its size, and a kind the app doesn't know a default one", () => {
    expect(stickerSize(StickerKind.TASK, firstPage)).toEqual(itemStickerSize);
    expect(stickerSize(StickerKind.EVENT, firstPage)).toEqual(itemStickerSize);
    expect(stickerSize(StickerKind.NOTE, firstPage)).toEqual(noteStickerSize);
    expect(stickerSize(99 as StickerKind, firstPage)).toEqual(unknownStickerSize);
  });

  it("gives every sticker on a calendar page the calendar's size", () => {
    expect(stickerSize(StickerKind.TASK, "month:2026-11")).toEqual(calendarStickerSize);
    expect(stickerSize(StickerKind.EVENT, "day:2026-11-17")).toEqual(calendarStickerSize);
  });
});

describe("stickersOn", () => {
  it("lists a page's stickers bottom first, by when they were placed or moved, settling equal times by id", () => {
    const stickers = [
      sticker("019a8f4e-0000-7000-8000-000000000003", { placedAt: 2000 }),
      sticker("019a8f4e-0000-7000-8000-000000000002", { placedAt: 1000 }),
      sticker("019a8f4e-0000-7000-8000-000000000001", { placedAt: 1000 }),
      sticker("019a8f4e-0000-7000-8000-000000000004", {
        pageId: itemPageId("019a8f4e-5c00-7000-8000-0000000000c2"),
      }),
    ];

    expect(stickersOn(firstPage, stickers).map(({ id }) => id.slice(-1))).toEqual(["1", "2", "3"]);
  });
});

describe("keepOnPage", () => {
  it("keeps the whole sticker on the page", () => {
    expect(keepOnPage({ x: -20, y: 900 }, itemStickerSize, a4Portrait)).toEqual({
      x: 0,
      y: a4Portrait.height - itemStickerSize.height,
    });
    expect(keepOnPage({ x: 100, y: 200 }, itemStickerSize, a4Portrait)).toEqual({ x: 100, y: 200 });
  });
});

describe("spotOnPage", () => {
  const body = firstPage;
  const made = new Map([
    [body, create(PageSchema, { id: body, kind: PageKind.ITEM, ...a4Portrait })],
  ]);

  it("starts at the top of a page that hasn't been made, which still has to be created", () => {
    expect(spotOnPage(body, StickerKind.TASK, new Map(), [], a4Portrait)).toEqual({
      at: { x: pageMargin, y: pageMargin },
      isNewPage: true,
    });
  });

  it("goes below the last sticker on the page", () => {
    const elsewhere = itemPageId("019a8f4e-5c00-7000-8000-0000000000c2");
    const stickers = [
      sticker("a", { pageId: body, y: 100 }),
      sticker("b", { pageId: elsewhere, y: 500 }),
    ];

    expect(spotOnPage(body, StickerKind.TASK, made, stickers, a4Portrait)).toEqual({
      at: { x: pageMargin, y: 100 + itemStickerSize.height + stickerGap },
      isNewPage: false,
    });
  });

  it("goes no higher than it's told, as below a note's head", () => {
    expect(
      spotOnPage(body, StickerKind.TASK, made, [], a4Portrait, { top: noteHeadRoom }).at,
    ).toEqual({ x: pageMargin, y: noteHeadRoom });
  });

  it("goes below the writing on the page and the last sticker", () => {
    const stickers = [sticker("a", { pageId: body, y: 100 })];
    const writing = [{ x: 200, y: 140, width: 160, height: 60 }];

    expect(spotOnPage(body, StickerKind.TASK, made, stickers, a4Portrait, { writing }).at).toEqual({
      x: pageMargin,
      y: 200 + stickerGap,
    });
  });

  it("takes the lowest spot on a full page", () => {
    const low = a4Portrait.height - pageMargin - itemStickerSize.height;
    const stickers = [sticker("a", { pageId: body, y: low })];

    expect(spotOnPage(body, StickerKind.TASK, made, stickers, a4Portrait).at).toEqual({
      x: pageMargin,
      y: low,
    });
  });
});

describe("ticksUnderStickers", () => {
  const { left, step, hour, timelineTop } = dayColumn;
  const tick = sizes.sticker.oneLine.tick;
  const nine = timelineTop + 2 * hour;

  function lying(id: string, fields: Partial<LyingSticker> & { level: number }): LyingSticker {
    const at = { x: left, y: nine };
    return { id, kind: StickerKind.TASK, at, size: calendarStickerSize, reach: null, ...fields };
  }

  it("finds a task whose checkbox's middle lies under a sticker stacked above it a step aside", () => {
    const stickers = [
      lying("under", { level: 1 }),
      lying("above", { at: { x: left + step, y: nine }, level: 3 }),
    ];

    expect(ticksUnderStickers(stickers, tick)).toEqual(new Set(["under"]));
  });

  it("finds one under a sticker a quarter of an hour later, which covers the middle of its checkbox", () => {
    const stickers = [
      lying("under", { level: 1 }),
      lying("above", { at: { x: left + step, y: nine + hour / 4 }, level: 3 }),
    ];

    expect(ticksUnderStickers(stickers, tick)).toEqual(new Set(["under"]));
  });

  it("leaves one whose checkbox shows but for its lower edge, under a sticker half an hour later", () => {
    const stickers = [
      lying("under", { level: 1 }),
      lying("above", { at: { x: left + step, y: nine + hour / 2 }, level: 3 }),
    ];

    expect(ticksUnderStickers(stickers, tick)).toEqual(new Set());
  });

  it("goes by how stickers stack, not by which one stepped aside", () => {
    const stickers = [
      lying("over", { level: 3 }),
      lying("stepped under", { at: { x: left + step, y: nine }, level: 1 }),
    ];

    expect(ticksUnderStickers(stickers, tick)).toEqual(new Set(["stepped under"]));
  });

  it("finds one under an event that runs down over its checkbox, and never an event", () => {
    const stickers = [
      lying("event under", { kind: StickerKind.EVENT, at: { x: left, y: nine - hour }, level: 1 }),
      lying("task", { at: { x: left + step, y: nine }, level: 3 }),
      lying("event", {
        kind: StickerKind.EVENT,
        at: { x: left, y: nine - hour },
        reach: hour * 2,
        level: 5,
      }),
    ];

    expect(ticksUnderStickers(stickers, tick)).toEqual(new Set(["task"]));
  });
});
