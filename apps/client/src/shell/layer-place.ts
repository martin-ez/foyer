import type { PageSize } from "@foyer/shared";
import { layers, sizes } from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { Point, Size } from "../page/sheet-camera";

/** Where an item's page opened as a layer lies in front of the view, and where its Close button
 *  is, in the view's points. */
export type LayerPlace = { page: Box; close: Point };

/** How many layers deep the layers opened on top of others still step further right and down;
 *  any opened on top of more lie where the last did. */
const steps = 3;

/** Where the layer `depth` layers above the first lies in a view `view` points large, for a page of
 *  `page`'s shape: on a wide screen, as tall as the view allows, in its middle, as wide as the page
 *  that tall, with Close beside its top-right corner; on a phone, at the foot at the full width, as
 *  tall as a page that wide while that leaves room for Close above its corner. Each layer on top of
 *  another lies a step further right and down, keeping its foot where the first's is. */
export function layerPlace({
  view,
  wide,
  page,
  depth,
}: {
  view: Size;
  wide: boolean;
  page: PageSize;
  depth: number;
}): LayerPlace {
  const ratio = page.height > 0 ? page.width / page.height : 0;
  const stepped = Math.min(Math.max(depth, 0), steps);
  const close = sizes.touchTarget;
  if (!wide) {
    const room = view.height - close - layers.close.above * 2;
    const first = Math.max(0, Math.min(ratio > 0 ? view.width / ratio : room, room));
    const height = Math.max(0, first - stepped * layers.step.y);
    const top = view.height - height;
    return {
      page: { left: 0, top, width: view.width, height },
      close: {
        x: view.width - layers.close.above - close,
        y: top - layers.close.above - close,
      },
    };
  }
  const tallest = view.height - layers.edge * 2;
  const widest = view.width - (layers.edge + close + layers.close.beside) * 2;
  const first = Math.max(0, Math.min(tallest, ratio > 0 ? widest / ratio : tallest));
  const height = Math.max(0, first - stepped * layers.step.y);
  const width = height * ratio;
  const left = (view.width - first * ratio) / 2 + stepped * layers.step.x;
  const top = (view.height - first) / 2 + stepped * layers.step.y;
  return {
    page: { left, top, width, height },
    close: { x: left + width + layers.close.beside, y: top },
  };
}

/** How far a layer lying at `place` moves, and how much smaller it is, as it grows out of the
 *  point `from` that opened it, such as the sticker or row tapped, at the start of its growing:
 *  its middle on `from`, `scale` times its size. Without a point, it grows from its own middle. */
export function grownFrom(place: Box, from: Point | null): { x: number; y: number; scale: number } {
  const middle = { x: place.left + place.width / 2, y: place.top + place.height / 2 };
  const at = from ?? middle;
  return { x: at.x - middle.x, y: at.y - middle.y, scale: openingScale };
}

/** How large a layer is, against its full size, as it starts to grow out of what opened it. */
const openingScale = 0.1;
