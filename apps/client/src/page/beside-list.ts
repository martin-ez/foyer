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

/** How a page beside a list spreads to the whole width. */
export type PageSpread = {
  /** Where the page lies beside the list, in the middle of the room its column keeps for it. */
  beside: Span;
  /** Where the page lies with the whole width. */
  whole: Span;
  /** Where the page's column, with the desk around the page, lies beside the list. */
  column: Span;
  /** Where the page's column lies with the whole width, with as much desk at the page's right as
   *  at its left, so the page lies in its middle. */
  wholeColumn: Span;
  /** Where the list's column lies. */
  list: Span;
};

/** How a page of `page`'s size spreads across a view `view` points large laid out as `layout`:
 *  from beside the list, `besideWidth` wide as it's fitted there, to the whole width, from the
 *  view's margin and the room `aside` a layout needs beside the page to the next page's edge. */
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
  return {
    beside: { left: at.page.left + before + (room - width) / 2, width },
    whole,
    column: { left: at.page.left, width: at.page.width },
    wholeColumn: { left: whole.left - before, width: whole.width + before * 2 },
    list: { left: at.list.left, width: at.list.width },
  };
}

/** How far a page `width` points wide on screen has spread: not at all at its width beside the
 *  list, and fully at its width with the whole width, or wider. */
export function spreadAmount({ beside, whole }: PageSpread, width: number): number {
  const range = whole.width - beside.width;
  if (!(range > 0)) return width > beside.width ? 1 : 0;
  return Math.min(1, Math.max(0, (width - beside.width) / range));
}

/** Where the list's column, the page's column and the next page's edge lie across a view
 *  `viewWidth` points wide while its page spreads by `amount`, from 0 beside the list to 1 with
 *  the whole width, as the page's column grows and pushes the list off the view's left edge. */
export function spreading(
  { beside, whole, column, wholeColumn, list }: PageSpread,
  amount: number,
  viewWidth: number,
): { list: Span; page: Span; edge: Span } {
  const share = Math.min(1, Math.max(0, amount));
  const along = (from: number, to: number) => from + (to - from) * share;
  const left = along(column.left, wholeColumn.left);
  const right = along(beside.left, whole.left) + along(beside.width, whole.width);
  return {
    list: { left: list.left + left - column.left, width: list.width },
    page: { left, width: along(column.width, wholeColumn.width) },
    edge: { left: right, width: Math.max(0, viewWidth - whole.left - whole.width) * share },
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
