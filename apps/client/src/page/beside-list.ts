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

/** Where a list and a page of `page`'s size lie side by side, in the middle of a view `view` points
 *  large laid out as `layout`: the list as wide as the device's, but never more than half the room,
 *  and the page as large as the room left under its bar allows. */
export function besideList(view: Size, page: PageSize, layout: Layout): BesideList {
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
  return {
    list: { left: left - margin, top: 0, width: listWidth + margin * 2, height: view.height },
    page: {
      left: left + listWidth + gap - deskMargin,
      top: 0,
      width: pageWidth + deskMargin * 2,
      height: Math.max(0, view.height - margin + deskMargin),
    },
    pageWidth,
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
