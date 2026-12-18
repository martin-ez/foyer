/** A size in points or pixels. */
export type Size = { width: number; height: number };

/** How a picture opened large is zoomed: `scale` times its shown size, about its middle, then
 *  moved `x` and `y` points. */
export type Zoomed = { scale: number; x: number; y: number };

/** A picture shown at its fitted size, unmoved. */
export const unzoomed: Zoomed = { scale: 1, x: 0, y: 0 };

/** The size a picture of `shape` shows at, as large as fits in `room`, keeping its shape. */
export function fittedIn(shape: Size, room: Size): Size {
  const width = Math.max(shape.width, 1);
  const height = Math.max(shape.height, 1);
  const scale = Math.max(0, Math.min(room.width / width, room.height / height));
  return { width: width * scale, height: height * scale };
}

/** How far a picture `pixels` big, shown `shown` points big on a screen of `density` pixels a point,
 *  zooms: a double tap takes it to its own pixels, at least twice its size, and it zooms up to
 *  twice that. */
export function zoomStops(
  pixels: Size,
  shown: Size,
  density: number,
): { own: number; most: number } {
  const own = Math.max(pixels.width / Math.max(shown.width * density, 1), 2);
  return { own, most: own * 2 };
}

/** A zoom kept within `most` and the picture's own size, moved no further than keeps the picture
 *  over the whole of where it's `shown`. */
export function keptIn(zoomed: Zoomed, shown: Size, most: number): Zoomed {
  const scale = Math.min(Math.max(zoomed.scale, 1), most);
  const across = (shown.width * (scale - 1)) / 2;
  const down = (shown.height * (scale - 1)) / 2;
  return {
    scale,
    x: Math.min(Math.max(zoomed.x, -across), across),
    y: Math.min(Math.max(zoomed.y, -down), down),
  };
}

/** The zoom at `scale` about `point`, in points from the middle of where the picture's shown, that
 *  keeps what lies under the point there, kept as `keptIn` keeps it. */
export function zoomAbout(
  zoomed: Zoomed,
  scale: number,
  point: { x: number; y: number },
  shown: Size,
  most: number,
): Zoomed {
  const at = Math.min(Math.max(scale, 1), most);
  const under = { x: (point.x - zoomed.x) / zoomed.scale, y: (point.y - zoomed.y) / zoomed.scale };
  return keptIn({ scale: at, x: point.x - at * under.x, y: point.y - at * under.y }, shown, most);
}

/** Where a double tap at `point` takes a picture: back to its shown size when it's zoomed, or else
 *  to its own pixels about the point. */
export function doubleTapped(
  zoomed: Zoomed,
  point: { x: number; y: number },
  shown: Size,
  stops: { own: number; most: number },
): Zoomed {
  if (zoomed.scale > 1) return unzoomed;
  return zoomAbout(zoomed, stops.own, point, shown, stops.most);
}
