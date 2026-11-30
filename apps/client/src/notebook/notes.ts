import { timestampMs } from "@bufbuild/protobuf/wkt";
import { itemPageId } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Page } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { describeDate } from "../page/calendar-date";

/** The `count` notes written most recently, newest first. */
export function recentNotes(items: Iterable<Item>, count: number): Item[] {
  return notesInOrder(items).reverse().slice(0, count);
}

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

/** The pages a notebook flips through: every page of the notes in the spaces given, the notes in
 *  the order they were made and each note's pages in order. */
export function notebookPages(
  known: { items: ReadonlyMap<string, Item>; pages: ReadonlyMap<string, Page> },
  spaceIds: ReadonlySet<string>,
): NotePage[] {
  const notes = notesInOrder(known.items.values()).filter(({ spaceId }) => spaceIds.has(spaceId));
  const pagesOf = new Map<string, Page[]>();
  for (const page of known.pages.values()) {
    if (page.itemId === "") continue;
    pagesOf.set(page.itemId, [...(pagesOf.get(page.itemId) ?? []), page]);
  }
  return notes.flatMap(({ id }) => pagesOfNote(id, pagesOf.get(id) ?? []));
}

/** The title a new note starts with: the day it was made, in the device's language unless
 *  `locale` says otherwise, such as "Note, November 30, 2026". */
export function newNoteTitle(date: string, locale?: string): string {
  return `Note, ${describeDate(date, locale)}`;
}
