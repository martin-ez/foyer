import type { Box } from "./calendar-layout";
import type { PageSize } from "./page";

/** What a sticker links to, which sets its size: a task, an event or a note. */
export type StickerKindName = "task" | "event" | "note";

/** The size of a task's or an event's sticker, in points, on any page but a calendar page: room for
 *  a line of its title, a second line under it, and a task's round tick. */
export const itemStickerSize: PageSize = { width: 224, height: 46 };

/** The size of a note's sticker, in points: a slip of paper with the note's first page in small,
 *  and a line of its title under it. */
export const noteStickerSize: PageSize = { width: 66, height: 88 };

/** The size of a sticker whose kind has no size of its own, drawn as a plain outline. */
export const unknownStickerSize: PageSize = { width: 160, height: 48 };

/** The space automatic placement leaves between stickers and the page's edges, in points. */
export const pageMargin = 36;

/** The space automatic placement leaves between one sticker and the next, in points. */
export const stickerGap = 12;

/** How far down a note's first page its head reaches, in points, where the page's guides start:
 *  automatic placement puts no sticker above it there. */
export const noteHeadRoom = 96;

/** The size of a sticker of a kind, in points, on any page but a calendar page. A kind an app
 *  doesn't know (null) gets `unknownStickerSize`. */
export function stickerSizeOf(kind: StickerKindName | null): PageSize {
  if (kind === null) return unknownStickerSize;
  return kind === "note" ? noteStickerSize : itemStickerSize;
}

/** A point on a page, in points from its top-left corner. */
export type PagePoint = { x: number; y: number };

/** A sticker already on a page, as placing the next one needs it: its top edge and its kind, and
 *  its height when its shape sets it rather than its kind, as a picture's does. */
export type StickerOnPage = { y: number; kind: StickerKindName | null; height?: number };

/** How high automatic placement may put a sticker on a page: no higher than `top`, and below
 *  `writing`, the boxes of the ink and typed text on it, in the page's points. */
export type SpotLimits = { top?: number; writing?: readonly Box[] };

/** The next free spot on a page for a sticker of `kind`: at the left margin, below the lowest
 *  sticker and the lowest writing on it and no higher than `top`, or null when it wouldn't fit
 *  above the bottom margin. */
export function nextStickerSpot(
  page: PageSize,
  stickers: readonly StickerOnPage[],
  kind: StickerKindName | null,
  { top = pageMargin, writing = [] }: SpotLimits = {},
): PagePoint | null {
  let lowest = top - stickerGap;
  for (const { y, kind, height } of stickers) {
    lowest = Math.max(lowest, y + (height ?? stickerSizeOf(kind).height));
  }
  for (const { y, height } of writing) lowest = Math.max(lowest, y + height);
  const at = { x: pageMargin, y: lowest + stickerGap };
  return at.y + stickerSizeOf(kind).height <= page.height - pageMargin ? at : null;
}

/** Where a new sticker of `kind` goes on a page that doesn't continue on another, such as a task's
 *  body page: the next free spot within `limits`, or the lowest spot on it when it's full. */
export function stickerSpotOnPage(
  page: PageSize,
  stickers: readonly StickerOnPage[],
  kind: StickerKindName | null,
  limits: SpotLimits = {},
): PagePoint {
  const lowest = Math.max(page.height - pageMargin - stickerSizeOf(kind).height, 0);
  return nextStickerSpot(page, stickers, kind, limits) ?? { x: pageMargin, y: lowest };
}
