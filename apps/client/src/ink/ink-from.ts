import type { Box } from "@foyer/shared";
import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import type { Point } from "../page/sheet-camera";

/** Another page whose ink a page shows within one of its boxes, with that page's top-left corner
 *  at the box's, such as a day's left column in its column of a week's page. */
export type InkFrom = { pageId: string; box: Box };

/** The strokes of another page a page shows within one of its boxes. */
export type ShownInk = InkFrom & { strokes: readonly Stroke[] };

/** Where a stroke written on a page goes: on the page whose box it lies wholly within, such as a
 *  day's column on a week, with its samples moved into that page's points, or else on the page
 *  it's written on. */
export function writtenOn<Samples extends { x: readonly number[]; y: readonly number[] }>(
  pageId: string,
  from: readonly InkFrom[],
  samples: Samples,
): { pageId: string; samples: Samples } {
  const { x: xs, y: ys } = samples;
  const holds = ({ box }: InkFrom) =>
    xs.length > 0 && xs.every((x, index) => within(box, { x, y: ys[index] ?? Number.NaN }));
  const page = from.find(holds);
  if (!page) return { pageId, samples };
  const { x: left, y: top } = page.box;
  return {
    pageId: page.pageId,
    samples: { ...samples, x: xs.map((x) => x - left), y: ys.map((y) => y - top) },
  };
}

/** Whether a point lies within a box, its edges included. */
export function within(box: Box, { x, y }: Point): boolean {
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
}
