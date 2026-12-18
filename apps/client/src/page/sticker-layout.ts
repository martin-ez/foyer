import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  type Box,
  imageStickerSize,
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

/** The size of a sticker on the page `pageId`, in points: its kind's, or a picture's, as tall as
 *  the picture's shape and its line under it, which shows its caption, or that it's `waiting` to
 *  be sent. */
export function sizeOfSticker(sticker: Sticker, pageId: string, waiting = false): PageSize {
  if (sticker.kind !== StickerKind.IMAGE) return stickerSize(sticker.kind, pageId);
  const shape = { width: sticker.imageWidth, height: sticker.imageHeight };
  return imageStickerSize(shape, waiting || sticker.caption !== "");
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
  const turned = turns[kind] ?? 0;
  const turn = Math.abs(turned) * (Math.PI / 180);
  const across = (width * (Math.cos(turn) - 1) + height * Math.sin(turn)) / 2 + shadowReach;
  const down = (width * Math.sin(turn) + height * (Math.cos(turn) - 1)) / 2 + shadowReach;
  return {
    x: at.x - across,
    y: at.y - down,
    width: width + across * 2,
    height: height + down * 2,
  };
}

const turns: Partial<Record<StickerKind, number>> = {
  [StickerKind.NOTE]: sizes.sticker.slip.turn,
  [StickerKind.IMAGE]: sizes.sticker.picture.turn,
};

const shadowReach = Math.max(
  0,
  ...depth.stuck.map(({ x, y, blur, spread = 0 }) => Math.abs(x) + Math.abs(y) + blur + spread),
);

/** A sticker as it lies on a page: where it's drawn, its size, how far down an event's runs, or
 *  null for its kind's own height, and the level it stacks at. */
export type LyingSticker = {
  id: string;
  kind: StickerKind;
  at: Point;
  size: PageSize;
  reach: number | null;
  level: number;
};

/** The task stickers whose checkbox, a ring `tick` points wide at the sticker's start, lies under
 *  another sticker: one stacked above it covers the middle of the ring, the half around its centre,
 *  so all that shows of the checkbox is its edge. */
export function ticksUnderStickers(stickers: readonly LyingSticker[], tick: number): Set<string> {
  const under = new Set<string>();
  for (const sticker of stickers) {
    if (sticker.kind !== StickerKind.TASK) continue;
    const { at, size } = sticker;
    const middle = {
      x: at.x + size.height / 2 - tick / 4,
      y: at.y + size.height / 2 - tick / 4,
      width: tick / 2,
      height: tick / 2,
    };
    const covered = stickers.some(
      (above) => above.level > sticker.level && meet(paperOf(above), middle),
    );
    if (covered) under.add(sticker.id);
  }
  return under;
}

function paperOf({ at, size, reach }: LyingSticker): Box {
  return { ...at, width: size.width, height: Math.max(reach ?? 0, size.height) };
}

function meet(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Where a new sticker of `kind` goes on a page such as a note's first page: the next free spot
 *  below the stickers on it and within `limits`, or on a full page, its lowest spot, stepped aside
 *  from the stickers already there. Says whether the page still has to be created. */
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
  return stickersOn(pageId, stickers).map((sticker) => ({
    x: sticker.x,
    y: sticker.y,
    kind: kindNames[sticker.kind] ?? null,
    ...(sticker.kind === StickerKind.IMAGE
      ? { height: sizeOfSticker(sticker, pageId).height }
      : null),
  }));
}

function placedAt(sticker: Sticker): number {
  return sticker.placedAt ? timestampMs(sticker.placedAt) : 0;
}
