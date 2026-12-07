import { timestampMs } from "@bufbuild/protobuf/wkt";
import { guidesNamed, itemPageId, type PageGuides } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Page } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { describeDate, localToday, weekdayOf } from "../page/calendar-date";

/** The notes among some items, in the order they were made, with notes made at the same moment
 *  in the order of their ids. */
export function notesInOrder(items: Iterable<Item>): Item[] {
  return [...items]
    .filter(({ kind }) => kind === ItemKind.NOTE)
    .sort((a, b) => written(a) - written(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function written(note: Item): number {
  return note.createdAt ? timestampMs(note.createdAt) : 0;
}

/** One of a note's pages, with its place among them, from 1. */
export type NotePage = { noteId: string; pageId: string; number: number };

/** A note's pages, in order: its first page, named by the note, whether or not anything has been
 *  put on it yet, then the pages added to it, by id, so by when they were added. */
export function pagesOfNote(noteId: string, pages: Iterable<Page>): NotePage[] {
  const first = itemPageId(noteId);
  const added = [...pages]
    .filter(({ id, itemId }) => itemId === noteId && id !== first)
    .map(({ id }) => id)
    .sort();
  return [first, ...added].map((pageId, index) => ({ noteId, pageId, number: index + 1 }));
}

/** The pages a space's notebook flips through: every page of the space's notes, the notes in the
 *  order they were made and each note's pages in order. */
export function notebookPages(
  known: { items: ReadonlyMap<string, Item>; pages: ReadonlyMap<string, Page> },
  spaceId: string,
): NotePage[] {
  const notes = notesInOrder(known.items.values()).filter((note) => note.spaceId === spaceId);
  const pagesOf = new Map<string, Page[]>();
  for (const page of known.pages.values()) {
    if (page.itemId === "") continue;
    pagesOf.set(page.itemId, [...(pagesOf.get(page.itemId) ?? []), page]);
  }
  return notes.flatMap(({ id }) => pagesOfNote(id, pagesOf.get(id) ?? []));
}

/** The page a notebook opens on: among its `pages`, the one anyone changed last within `today`,
 *  the device's own day, by when the household says each changed; or null when nobody changed
 *  one that day. Of pages that changed at the same moment, the later one. */
export function pageChangedToday(
  pages: readonly NotePage[],
  made: ReadonlyMap<string, Page>,
  today: string,
): NotePage | null {
  let latest: { page: NotePage; at: number } | null = null;
  for (const page of pages) {
    const changedAt = made.get(page.pageId)?.changedAt;
    if (!changedAt) continue;
    const at = timestampMs(changedAt);
    if (localToday(new Date(at)) !== today) continue;
    if (latest === null || at >= latest.at) latest = { page, at };
  }
  return latest?.page ?? null;
}

/** The title a new note starts with: the day it was made, in the device's language unless
 *  `locale` says otherwise, such as "Note, November 30, 2026". */
export function newNoteTitle(date: string, locale?: string): string {
  return `Note, ${describeDate(date, locale)}`;
}

/** The guides a page made at `at` among a notebook's `pages` starts with: those of the page before
 *  it, or of the nearest page before that one that has been made, since a page not made yet would
 *  start with them too; or blank at the start of the notebook. */
export function guidesBefore(
  pages: readonly NotePage[],
  at: number,
  made: ReadonlyMap<string, Page>,
): PageGuides {
  for (let index = at - 1; index >= 0; index--) {
    const page = made.get(pages[index]?.pageId ?? "");
    if (page) return guidesNamed(page.guides);
  }
  return "blank";
}

/** What a notebook's page prints at its head, in the device's days and language unless `locale`
 *  says otherwise: a note's first page, its `note`'s title and the day it was made; a `fresh` page,
 *  today with its weekday, such as "Wednesday 2 December 2026"; an added page, nothing. */
export function headOf(
  page: NotePage,
  note: Item | undefined,
  fresh: boolean,
  locale?: string,
  now = new Date(),
): { title?: string; day?: string } | null {
  if (page.pageId !== itemPageId(page.noteId)) return null;
  const today = localToday(now);
  if (fresh) return { day: `${weekdayOf(today, locale)} ${describeDate(today, locale)}` };
  if (!note) return null;
  const made = note.createdAt && localToday(new Date(timestampMs(note.createdAt)));
  return { title: note.title, ...(made ? { day: describeDate(made, locale) } : null) };
}

/** What the line that opens a notebook says about it: how many `notes` it holds, and the title of
 *  the one whose page anyone changed last today, if any, such as "12 notes · changed today:
 *  Spring planting". */
export function describeNotebook({
  notes,
  changedToday,
}: {
  notes: number;
  changedToday: string | null;
}): string {
  const count = notes === 0 ? "No notes yet" : notes === 1 ? "1 note" : `${notes} notes`;
  return changedToday === null ? count : `${count} · changed today: ${changedToday}`;
}
