import type { PageSize } from "@foyer/shared";
import { type Layout, sizes, spacing } from "../design/tokens";
import { deskMargin, type Size } from "./sheet-camera";

/** A box in a view, in points from the view's top-left corner. */
export type Box = { left: number; top: number; width: number; height: number };

/** Where a list and a page beside it lie on a wide screen. */
export type BesideList = {
  /** The list's column, with the view's side margin on either side of what it holds. */
  list: Box;
  /** The page's column: its bar, then the desk it lies on, with the desk's margin around it. */
  page: Box;
  /** How wide the page is, in its column, before anything else above it takes some of its height. */
  pageWidth: number;
};

/** The height of the bar above a page, with the space above it. */
export const pageBarHeight = spacing.small + sizes.touchTarget;

/** Where a list and a page of `page`'s size lie side by side in a view `view` points large laid out
 *  as `layout`: the list as wide as the device's, but at most half the room, and the page as large
 *  as the room under its bar allows, with the larger of `aside` and the desk's margin beside it. */
export function besideList(
  view: Size,
  page: PageSize,
  layout: Layout,
  aside: number = deskMargin,
): BesideList {
  const device = layout.device === "desktop" ? "desktop" : "iPad";
  const { margin } = layout;
  const gap = sizes.besideList.gap[device];
  const listWidth = Math.max(
    0,
    Math.min(sizes.besideList.list[device], (view.width - margin * 2 - gap) / 2),
  );
  const room = {
    width: view.width - margin * 2 - gap - listWidth,
    height: view.height - pageBarHeight - spacing.small - margin,
  };
  const scale =
    page.width > 0 && page.height > 0
      ? Math.max(0, Math.min(room.width / page.width, room.height / page.height))
      : 0;
  const pageWidth = page.width * scale;
  const left = (view.width - listWidth - gap - pageWidth) / 2;
  const before = deskBeside(aside);
  return {
    list: { left: left - margin, top: 0, width: listWidth + margin * 2, height: view.height },
    page: {
      left: left + listWidth + gap - before,
      top: 0,
      width: pageWidth + before + deskMargin,
      height: Math.max(0, view.height - margin + deskMargin),
    },
    pageWidth,
  };
}

/** How tall the desk under a page's bar is at most, for a page of `page`'s size `width` points
 *  wide on the screen: the page with the desk's margin above and below it, so that a page shorter
 *  than its column, as on an iPad held upright, lies at the top, right under its bar. */
export function deskHeightFor(page: PageSize, width: number): number {
  if (!(page.width > 0) || !(width > 0)) return 0;
  return (page.height * width) / page.width + deskMargin * 2;
}

/** How much desk a page's column keeps beside the page's left edge: the desk's margin, or the room
 *  `aside` a layout needs there for what it prints, such as a day's hours, where that's more. */
export function deskBeside(aside: number = deskMargin): number {
  return Math.max(deskMargin, aside);
}

/** Where a page lies across a view, in points from the view's left edge. */
export type Span = { left: number; width: number };

/** How a page beside a list spreads to the whole width, and on to edge to edge. */
export type PageSpread = {
  /** Where the page lies beside the list, in the middle of the room its column keeps for it. */
  beside: Span;
  /** Where the page lies across the width, under the title row. */
  whole: Span;
  /** Where the page lies edge to edge, over the title row too, with the room `aside` beside its
   *  left edge and nothing at its right. */
  edge: Span;
  /** Where the page's column, with the desk around the page, lies beside the list. */
  column: Span;
  /** Where the page's column lies across the width, with as much desk at the page's right as at
   *  its left, so the page lies in its middle. */
  wholeColumn: Span;
  /** Where the list's column lies. */
  list: Span;
};

/** How a page of `page`'s size spreads across a view `view` points large laid out as `layout`:
 *  from beside the list, `besideWidth` wide, to the whole width, from the view's margin and the
 *  room `aside` beside the page to the next page's edge, and then to the view's right edge. */
export function pageSpread(
  view: Size,
  page: PageSize,
  layout: Layout,
  besideWidth?: number,
  aside?: number,
): PageSpread {
  const at = besideList(view, page, layout, aside);
  const width = besideWidth ?? at.pageWidth;
  const before = deskBeside(aside);
  const room = at.page.width - before - deskMargin;
  const left = layout.margin + (aside ?? 0);
  const whole = { left, width: Math.max(width, view.width - left - nextPageEdge(layout)) };
  const edge = { left: aside ?? 0, width: Math.max(whole.width, view.width - (aside ?? 0)) };
  return {
    beside: { left: at.page.left + before + (room - width) / 2, width },
    whole,
    edge,
    column: { left: at.page.left, width: at.page.width },
    wholeColumn: { left: whole.left - before, width: whole.width + before * 2 },
    list: { left: at.list.left, width: at.list.width },
  };
}

/** Where the list, the page's column, the next page's edge, the page within its column and the
 *  desk's margin lie across a view `viewWidth` wide, with the page spread `toAcross` of the way to
 *  across the width and `toEdge` on to edge to edge, from 0 to 1, over the list, which stays. */
export function spreading(
  { beside, whole, edge, column, wholeColumn, list }: PageSpread,
  toAcross: number,
  toEdge: number,
  viewWidth: number,
): { list: Span; page: Span; edge: Span; left: number; margin: number } {
  const across = Math.min(1, Math.max(0, toAcross));
  const out = Math.min(1, Math.max(0, toEdge));
  const along = (from: number, to: number, share: number) => from + (to - from) * share;
  const before = whole.left - wholeColumn.left;
  const room = column.width - before - deskMargin;
  const pageLeft = along(along(beside.left, whole.left, across), edge.left, out);
  const pageWidth = along(along(beside.width, whole.width, across), edge.width, out);
  const left =
    out > 0
      ? along(before, edge.left, out)
      : before + (Math.max(room, beside.width) - beside.width) * (1 - across) * 0.5;
  return {
    list,
    page: {
      left: along(along(column.left, wholeColumn.left, across), 0, out),
      width: along(along(column.width, wholeColumn.width, across), viewWidth, out),
    },
    edge: {
      left: pageLeft + pageWidth,
      width: Math.max(0, viewWidth - whole.left - whole.width) * across * (1 - out),
    },
    left,
    margin: deskMargin * (1 - out),
  };
}

/** How wide the next page's edge is beside a page with the whole width, or a notebook's page on a
 *  phone, laid out as `layout`. */
export function nextPageEdge(layout: Layout): number {
  return sizes.nextPage.edge[layout.device];
}

/** How wide the edge of a notebook's back cover is beside its last page with the whole width, or
 *  on a phone, laid out as `layout`. */
export function backCoverEdge(layout: Layout): number {
  return sizes.nextPage.cover[layout.device];
}

/** How far in from a phone's left edge a notebook's page lies, with the next page's edge at its
 *  right. */
export const phonePageInset = spacing.medium;
