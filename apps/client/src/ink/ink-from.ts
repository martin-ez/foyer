import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { type PageInBox, within } from "../page/page-in-box";

/** The strokes of another page a page shows within one of its boxes. */
export type ShownInk = PageInBox & { strokes: readonly Stroke[] };

/** Where a stroke written on a page goes: on the page whose box it lies wholly within, such as a
 *  day's column on a week, with its samples moved into that page's points, or else on the page
 *  it's written on. */
export function writtenOn<Samples extends { x: readonly number[]; y: readonly number[] }>(
  pageId: string,
  from: readonly PageInBox[],
  samples: Samples,
): { pageId: string; samples: Samples } {
  const { x: xs, y: ys } = samples;
  const holds = ({ box }: PageInBox) =>
    xs.length > 0 && xs.every((x, index) => within(box, { x, y: ys[index] ?? Number.NaN }));
  const page = from.find(holds);
  if (!page) return { pageId, samples };
  const { x: left, y: top } = page.box;
  return {
    pageId: page.pageId,
    samples: { ...samples, x: xs.map((x) => x - left), y: ys.map((y) => y - top) },
  };
}
