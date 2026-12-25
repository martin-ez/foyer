/** How large something is, in points or in pixels. */
export type Size = { width: number; height: number };

/** A place, in points from the middle of the screen's part a picture shows in. */
export type Point = { x: number; y: number };

/** A place on the screen, as events have it. */
export type Place = { clientX: number; clientY: number };

/** How many times larger than usual a picture shows, and how far its middle is from where it
 *  usually is. */
export type Zoom = Point & { scale: number };

/** What a zoom stays within: the picture's size as it usually shows, the room there is for it, and
 *  the most it can be enlarged. */
export type Bounds = { shown: Size; room: Size; most: number };

/** A picture as it usually shows. */
export const unzoomed: Zoom = { scale: 1, x: 0, y: 0 };

const alwaysUpTo = 3;

/** How large a picture shows so that all of it is in sight, and never larger than it is. */
export function fitted(picture: Size, room: Size): Size {
  const scale = Math.min(1, room.width / picture.width, room.height / picture.height);
  return { width: picture.width * scale, height: picture.height * scale };
}

/** The most a picture can be enlarged: until its own pixels show, and always a few times. */
export function mostOf(picture: Size, shown: Size): number {
  return Math.max(alwaysUpTo, picture.width / shown.width);
}

/** A zoom enlarged to `scale`, so that what was at `from` is at `to`, as far as its bounds let
 *  it. */
export function zoomedTo(zoom: Zoom, scale: number, from: Point, to: Point, bounds: Bounds): Zoom {
  const kept = Math.min(bounds.most, Math.max(1, scale));
  const grows = kept / zoom.scale;
  return keptIn(
    { scale: kept, x: to.x - (from.x - zoom.x) * grows, y: to.y - (from.y - zoom.y) * grows },
    bounds,
  );
}

/** A zoom moved as little as it takes for the picture to leave no room empty that it could fill. */
export function keptIn({ scale, x, y }: Zoom, { shown, room }: Bounds): Zoom {
  const within = (at: number, size: number, space: number) => {
    const past = Math.max(0, (size * scale - space) / 2);
    return Math.min(past, Math.max(-past, at));
  };
  return {
    scale,
    x: within(x, shown.width, room.width),
    y: within(y, shown.height, room.height),
  };
}
