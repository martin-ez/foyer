import { type Timestamp, timestampMs } from "@bufbuild/protobuf/wkt";
import type { Box, PageSize } from "@foyer/shared";
import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import type { Sticker } from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import type { ShownInk } from "../ink/ink-from";
import { boundsOf } from "../ink/stroke-outline";
import type { LaidOutGroup, ShownGroup } from "../text/text-layout";
import type { Point } from "./sheet-camera";
import type { Drawn } from "./stacked-drawing";
import { cutTo, grown, inStackingOrder, type Stackable } from "./stacking";
import { sizeOfSticker, stickerBounds } from "./sticker-layout";

/** Something a page shows that stacks: a sticker, or ink or text, with what Skia draws of it. */
export type ThingOnPage = Stackable & { drawn?: Drawn };

const textOverhang = 2;

/** What a page shows that stacks: its stickers, drawn where `placeOf` and `reachOf` say and as big
 *  as `sizeOf` says, by default their own size, its strokes and its text, and the strokes and text
 *  of other pages it shows in its boxes. */
export function thingsOnPage({
  pageId,
  stickers,
  placeOf,
  reachOf,
  sizeOf = (sticker) => sizeOfSticker(sticker, pageId),
  strokes,
  strokesFrom,
  text,
}: {
  pageId: string;
  stickers: readonly Sticker[];
  placeOf: (sticker: Sticker) => Point;
  reachOf: (sticker: Sticker) => number | null;
  sizeOf?: (sticker: Sticker) => PageSize;
  strokes: readonly Stroke[];
  strokesFrom: readonly ShownInk[];
  text: readonly ShownGroup[];
}): ThingOnPage[] {
  return [
    ...stickers.map((sticker) => ({
      key: `sticker ${sticker.id}`,
      id: sticker.id,
      at: msOf(sticker.placedAt),
      sticker: true,
      bounds: () =>
        stickerBounds(sticker.kind, placeOf(sticker), sizeOf(sticker), reachOf(sticker)),
    })),
    ...strokes.map((stroke) => strokeOnPage(stroke)),
    ...strokesFrom.flatMap(({ box, strokes }) =>
      strokes.map((stroke) => strokeOnPage(stroke, box)),
    ),
    ...text.map((shown) => {
      const { group, height, box } = shown;
      const own = group.pageId === pageId;
      const where = { x: box.x + group.x, y: box.y + group.y, width: group.width, height };
      return {
        key: `text ${group.id}`,
        id: group.id,
        at: msOf(group.placedAt),
        sticker: false,
        bounds: () => cutTo(grown(where, textOverhang), box),
        drawn: own ? { text: shown } : { text: shown, box },
      };
    }),
  ];
}

/** A page's ink and text in the order they stack, bottom first, as on a page with no stickers. */
export function inkAndText(strokes: readonly Stroke[], text: readonly LaidOutGroup[]): Drawn[] {
  const things: { at: number; id: string; drawn: Drawn }[] = [
    ...strokes.map((stroke) => ({ at: msOf(stroke.drawnAt), id: stroke.id, drawn: { stroke } })),
    ...text.map((laidOut) => ({
      at: msOf(laidOut.group.placedAt),
      id: laidOut.group.id,
      drawn: { text: laidOut },
    })),
  ];
  return inStackingOrder(things).map(({ drawn }) => drawn);
}

function strokeOnPage(stroke: Stroke, box?: Box): ThingOnPage {
  return {
    key: `stroke ${stroke.id}`,
    id: stroke.id,
    at: msOf(stroke.drawnAt),
    sticker: false,
    bounds: () => {
      const bounds = boundsOf(stroke);
      if (!box) return bounds;
      return cutTo({ ...bounds, x: bounds.x + box.x, y: bounds.y + box.y }, box);
    },
    drawn: box ? { stroke, box } : { stroke },
  };
}

function msOf(time: Timestamp | undefined): number {
  return time ? timestampMs(time) : 0;
}
