import type { PageSize } from "@foyer/shared";
import { layers, pile, sizes } from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { Point, Size } from "../page/sheet-camera";

/** Where an item's page opened as a layer lies in front of the view, and where its Close button
 *  is, in the view's points. */
export type LayerPlace = { page: Box; close: Point };

const steps = 3;

/** Where the layer `depth` layers above the first lies in `view`: on a wide screen as tall as it
 *  allows, in its middle, Close beside its top-right corner; on a phone at its foot, full width,
 *  Close above its corner, or the whole view when it's `whole`. Each layer on top lies a step right
 *  and down, its foot kept. */
export function layerPlace({
  view,
  wide,
  page,
  depth,
  whole = false,
}: {
  view: Size;
  wide: boolean;
  page: PageSize;
  depth: number;
  whole?: boolean;
}): LayerPlace {
  const ratio = page.height > 0 ? page.width / page.height : 0;
  const stepped = Math.min(Math.max(depth, 0), steps);
  const close = sizes.touchTarget;
  if (!wide && whole) {
    return {
      page: { left: 0, top: 0, width: view.width, height: view.height },
      close: { x: view.width - layers.close.above - close, y: layers.close.above },
    };
  }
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

/** Where a page put away goes on a phone, in `view`'s points: into its notebook, the front card of
 *  the pile in the bottom-left corner, as much of it as shows; or back into the capture button, in
 *  the bottom-right corner. On a wide screen, with no pile, none: it goes back where it came from. */
export function putAwayInto(view: Size, wide: boolean, into: "notebook" | "button"): Box | null {
  if (wide) return null;
  if (into === "button") {
    const corner = sizes.captureCorner.phone;
    const size = sizes.capture.phone;
    const left = view.width - corner.right - size;
    return { left, top: view.height - corner.bottom - size, width: size, height: size };
  }
  const [front] = pile.slots;
  const shows = front?.shows ?? 0;
  return {
    left: front?.left ?? 0,
    top: view.height - shows,
    width: pile.card.width,
    height: shows,
  };
}

/** Where a layer lying at `place` starts growing out of `from` and ends shrinking back into it:
 *  moved by `x` and `y` onto the box's top-left corner, scaled to its width and cut off `height` of
 *  its points down. A point is the middle of the page in small; without one, its own middle is. */
export function grownFrom(
  place: Box,
  from: Box | Point | null,
): { x: number; y: number; scale: number; height: number } {
  const start = from === null || !("width" in from) ? inSmall(place, from) : from;
  const scale = place.width > 0 ? start.width / place.width : 1;
  const height = scale > 0 ? Math.min(place.height, start.height / scale) : place.height;
  return { x: start.left - place.left, y: start.top - place.top, scale, height };
}

/** How a layer pulled `pulled` points down and let go, the finger moving down `speed` points a
 *  millisecond, shrinks straight back to `from`, as `grownFrom` gives it: `distance` points away,
 *  at first `speed` shares of that a second, the finger's speed its way, or none if that's up. */
export function shrinkingBack(
  from: { x: number; y: number },
  pulled: number,
  speed: number,
): { distance: number; speed: number } {
  const down = from.y - pulled;
  const distance = Math.hypot(from.x, down);
  if (distance < 1) return { distance, speed: 0 };
  const along = (speed * down) / distance;
  return { distance, speed: (Math.max(0, along) * 1000) / distance };
}

function inSmall(place: Box, around: Point | null): Box {
  const middle = around ?? { x: place.left + place.width / 2, y: place.top + place.height / 2 };
  const width = place.width * openingScale;
  const height = place.height * openingScale;
  return { left: middle.x - width / 2, top: middle.y - height / 2, width, height };
}

const openingScale = 0.1;
