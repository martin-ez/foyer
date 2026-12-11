import {
  dayPageId,
  itemPageId,
  monthPageId,
  monthPageSize,
  type PageSize,
  pageSizeFor,
  weekPageId,
  weekPageSize,
} from "@foyer/shared";
import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Page } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { titleOf } from "../notebook/notes";
import { describeDay, describeMonth, describeWeek } from "./calendar-date";

/** A page someone can open: a month, week (named by its Monday) or day of the calendar, an item's
 *  first page, or the page added to a note that `pageId` names. `number` is its place among a
 *  note's pages, from 1, and `title` names a fresh page's note until the note is made. */
export type OpenPage =
  | { kind: "month"; month: string }
  | { kind: "week"; monday: string }
  | { kind: "day"; date: string }
  | { kind: "item"; itemId: string; pageId?: string; number?: number; title?: string };

/** The id the household knows the page by. */
export function pageIdOf(page: OpenPage): string {
  switch (page.kind) {
    case "month":
      return monthPageId(page.month);
    case "week":
      return weekPageId(page.monday);
    case "day":
      return dayPageId(page.date);
    case "item":
      return page.pageId ?? itemPageId(page.itemId);
  }
}

/** The page's size: the one it was made with, when it has been made, or else the size a new page
 *  of its kind gets. */
export function sizeOf(page: OpenPage, made: ReadonlyMap<string, Page>): PageSize {
  const stored = made.get(pageIdOf(page));
  if (stored) return { width: stored.width, height: stored.height };
  if (page.kind === "month") return monthPageSize(page.month);
  return page.kind === "week" ? weekPageSize : pageSizeFor(page.kind);
}

/** What the page is, as people read it, such as "November 2026", "Tuesday, November 17, 2026", a
 *  task's title for its body page, or what a note is called for its pages, as in "Gift ideas, page
 *  2". */
export function describePage(
  page: OpenPage,
  known: { items: ReadonlyMap<string, Item> },
  locale?: string,
): string {
  if (page.kind === "month") return describeMonth(page.month, locale);
  if (page.kind === "week") return describeWeek(page.monday, locale);
  if (page.kind === "day") return describeDay(page.date, locale);
  const item = known.items.get(page.itemId);
  const title = (item && titleOf(item, locale)) ?? page.title ?? "Task";
  return page.number === undefined ? title : `${title}, page ${page.number}`;
}
