import type { Box, PageSize } from "@foyer/shared";
import type { Point } from "./sheet-camera";

/** Another page a page shows within one of its boxes, with that page's top-left corner at the
 *  box's, such as a day's left column in its column of a week's page. */
export type PageInBox = { pageId: string; box: Box };

/** Where a page shows each page it shows, by id: itself on the whole page, and each of `inBoxes`
 *  in its box. */
export function boxesShownOn(
  pageId: string,
  page: PageSize,
  inBoxes: readonly PageInBox[],
): Map<string, Box> {
  const boxes = new Map(inBoxes.map(({ pageId, box }) => [pageId, box]));
  boxes.set(pageId, { x: 0, y: 0, width: page.width, height: page.height });
  return boxes;
}

/** The page of the box a point lies within, with the point in that page's points, or null. */
export function pageAt(
  pages: readonly PageInBox[],
  point: Point,
): { page: PageInBox; at: Point } | null {
  const page = pages.find(({ box }) => within(box, point));
  return page ? { page, at: { x: point.x - page.box.x, y: point.y - page.box.y } } : null;
}

/** Whether a point lies within a box, its edges included. */
export function within(box: Box, { x, y }: Point): boolean {
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
}
