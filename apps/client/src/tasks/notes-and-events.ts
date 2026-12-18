import { timestampMs } from "@bufbuild/protobuf/wkt";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Page } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { midnightOf, timeOf } from "../calendar/events";
import { pagesOfNote } from "../notebook/notes";
import { localToday } from "../page/calendar-date";

/** A note as a space's Notes section lists it: how many pages it has, and when anyone last changed
 *  it, in milliseconds since 1970. */
export type ListedNote = {
  readonly note: Item;
  readonly pages: number;
  readonly changedAt: number;
};

/** An event as a space's Events section lists it, and whether it's an occurrence of a repeating
 *  series. */
export type ListedEvent = { readonly event: Item; readonly repeats: boolean };

/** Every note of the space `spaceId`, at any depth, the one anyone changed last first: by when one
 *  of its pages last changed, or when it was made if that's later. Notes changed at the same
 *  moment come in the order of their ids, the later first. */
export function notesOfSpace(
  spaceId: string,
  items: Iterable<Item>,
  pages: Iterable<Page>,
): ListedNote[] {
  const pagesOf = new Map<string, Page[]>();
  for (const page of pages) {
    if (page.itemId === "") continue;
    pagesOf.set(page.itemId, [...(pagesOf.get(page.itemId) ?? []), page]);
  }
  const listed: ListedNote[] = [];
  for (const note of items) {
    if (note.kind !== ItemKind.NOTE || note.spaceId !== spaceId) continue;
    const own = pagesOf.get(note.id) ?? [];
    const changes = own.map(({ changedAt }) => (changedAt ? timestampMs(changedAt) : 0));
    const made = note.createdAt ? timestampMs(note.createdAt) : 0;
    listed.push({
      note,
      pages: pagesOfNote(note.id, own).length,
      changedAt: Math.max(made, ...changes),
    });
  }
  return listed.sort(
    (a, b) =>
      b.changedAt - a.changedAt || (a.note.id < b.note.id ? 1 : a.note.id > b.note.id ? -1 : 0),
  );
}

/** The events of the space `spaceId`, at any depth, that haven't ended by `now`, in milliseconds
 *  since 1970 by the device's clock: the one that starts soonest first, all-day ones before those
 *  starting at their midnight, then by title. A repeating series shows once, as its soonest
 *  occurrence that hasn't ended. */
export function eventsOfSpace(spaceId: string, items: Iterable<Item>, now: number): ListedEvent[] {
  const today = localToday(new Date(now));
  const soonest = new Map<string, { event: Item; allDay: boolean; startsAt: number }>();
  for (const event of items) {
    if (event.spaceId !== spaceId) continue;
    const time = timeOf(event);
    if (!time) continue;
    if (time.allDay ? time.endsOn < today : time.endsAt <= now) continue;
    const startsAt = time.allDay ? midnightOf(time.startsOn) : time.startsAt;
    const key = event.seriesId === "" ? event.id : `series ${event.seriesId}`;
    const was = soonest.get(key);
    if (was && was.startsAt <= startsAt) continue;
    soonest.set(key, { event, allDay: time.allDay, startsAt });
  }
  return [...soonest.values()]
    .sort(
      (a, b) =>
        a.startsAt - b.startsAt ||
        Number(b.allDay) - Number(a.allDay) ||
        a.event.title.localeCompare(b.event.title),
    )
    .map(({ event }) => ({ event, repeats: event.seriesId !== "" }));
}
