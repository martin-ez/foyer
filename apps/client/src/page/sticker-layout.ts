import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  type Box,
  type PageSize,
  type SpotLimits,
  type StickerKindName,
  type StickerOnPage,
  stickerSizeOn,
  stickerSpotOnPage,
} from "@foyer/shared";
import type { Page } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { type Sticker, StickerKind } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import { depth, sizes } from "../design/tokens";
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

/** Where a sticker of `kind` can show on its page, in points: its paper, at `at` and `size`, or as
 *  far down as `reach` when that's further, turned as its kind is, with the shadow it casts. */
export function stickerBounds(
  kind: StickerKind,
  at: Point,
  size: PageSize,
  reach: number | null,
): Box {
  const width = size.width;
  const height = Math.max(reach ?? 0, size.height);
  const turn = kind === StickerKind.NOTE ? Math.abs(sizes.sticker.slip.turn) * (Math.PI / 180) : 0;
  const across = (width * (Math.cos(turn) - 1) + height * Math.sin(turn)) / 2 + shadowReach;
  const down = (width * Math.sin(turn) + height * (Math.cos(turn) - 1)) / 2 + shadowReach;
  return {
    x: at.x - across,
    y: at.y - down,
    width: width + across * 2,
    height: height + down * 2,
  };
}

const shadowReach = Math.max(
  0,
  ...depth.stuck.map(({ x, y, blur, spread = 0 }) => Math.abs(x) + Math.abs(y) + blur + spread),
);

/** Where a new sticker of `kind` goes on a page such as a task's body page: the next free spot
 *  below the stickers on it and within `limits`, or the lowest spot on it when it's full. Says
 *  whether the page still has to be created. */
export function spotOnPage(
  pageId: string,
  kind: StickerKind,
  pages: ReadonlyMap<string, Page>,
  stickers: Iterable<Sticker>,
  newPageSize: PageSize,
  limits: SpotLimits = {},
): { at: Point; isNewPage: boolean } {
  const page = pages.get(pageId) ?? newPageSize;
  const at = stickerSpotOnPage(page, onPage(pageId, stickers), kindNames[kind] ?? null, limits);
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
