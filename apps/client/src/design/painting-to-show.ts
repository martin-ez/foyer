import type { PaintValue } from "@foyer/shared";
import type { PaintingToShow } from "../../modules/documents";
import type { Painting } from "./composition";
import { orderOf, sideOfTile } from "./paint-order";
import { valueNames } from "./paint-shaders";

/** A painting as the iPad takes it, to cover a view so many `points` large on a screen with
 *  `density` pixels to a point. */
export function paintingToShow(
  painting: Painting,
  mix: PaintValue,
  points: { width: number; height: number },
  density: number,
): PaintingToShow {
  const size = {
    width: Math.ceil(points.width * density),
    height: Math.ceil(points.height * density),
    density,
  };
  const { values, coats } = orderOf(painting, mix, size);
  const place = JSON.stringify([painting, size]);
  return {
    ...size,
    place,
    key: `${place}${JSON.stringify(mix)}`,
    shuffle: mix.shuffle,
    tile: sideOfTile(density),
    values: valueNames.map((name) => values[name]),
    coats,
  };
}
