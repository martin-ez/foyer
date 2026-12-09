import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  type PageSize,
  type StickerKindName,
  type StickerOnPage,
  stickerSizeOn,
  stickerSpotOnPage,
} from "@foyer/shared";
import type { Page } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { type Sticker, StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import type { Point } from "./sheet-camera";

const kindNames: Partial<Record<StickerKind, StickerKindName>> = {
  [StickerKind.TASK]: "task",
  [StickerKind.EVENT]: "event",
  [StickerKind.NOTE]: "note",
};

/** The size of a sticker of a kind on a page, in points. Each kind has a fixed size, and every
 *  sticker on a calendar page has the calendar's. */
export function stickerSize(kind: StickerKind, pageId: string): PageSize {
  return stickerSizeOn(pageId, kindNames[kind] ?? null);
}

/** The stickers on a page, in the order they stack, bottom first: by when they were placed or last
 *  moved, with equal times settled by id. */
export function stickersOn(pageId: string, stickers: Iterable<Sticker>): Sticker[] {
  return [...stickers]
    .filter((sticker) => sticker.pageId === pageId)
    .sort((a, b) => placedAt(a) - placedAt(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Where a new sticker of `kind` goes on a page such as a task's body page: the next free spot
 *  below the last one and no higher than `top`, or the lowest spot on it when it's full. Says
 *  whether the page still has to be created. */
export function spotOnPage(
  pageId: string,
  kind: StickerKind,
  pages: ReadonlyMap<string, Page>,
  stickers: Iterable<Sticker>,
  newPageSize: PageSize,
  top?: number,
): { at: Point; isNewPage: boolean } {
  const page = pages.get(pageId) ?? newPageSize;
  const at = stickerSpotOnPage(page, onPage(pageId, stickers), kindNames[kind] ?? null, top);
  return { at, isNewPage: !pages.has(pageId) };
}

/** Where a sticker of `size` ends up when dragged to `at`: as close to it as keeps the whole sticker
 *  on the page. */
export function keepOnPage(at: Point, size: PageSize, page: PageSize): Point {
  return {
    x: Math.min(Math.max(at.x, 0), Math.max(page.width - size.width, 0)),
    y: Math.min(Math.max(at.y, 0), Math.max(page.height - size.height, 0)),
  };
}

function onPage(pageId: string, stickers: Iterable<Sticker>): StickerOnPage[] {
  return stickersOn(pageId, stickers).map(({ y, kind }) => ({ y, kind: kindNames[kind] ?? null }));
}

function placedAt(sticker: Sticker): number {
  return sticker.placedAt ? timestampMs(sticker.placedAt) : 0;
}
