import type { Item } from "../gen/foyer/documents/v1/item_pb";
import { newId } from "../id";
import { timeOfDay } from "../time";
import { type ChangeValue, change, placeAfter } from "./actions";
import { moveDue } from "./budget-actions";
import { changeWhen } from "./dating";
import { dayOf, hasTime, movedTo, type WhenValue } from "./item";
import { moveRowsToEnd } from "./moving";
import type { OccurrenceValue } from "./series";
import { shownIn } from "./time-zone";
import { endingOn, lasting, startingAt, withoutTime } from "./when";
import type { DocumentRows, Written } from "./writing";

/** Starts a task for a day, the last line of a space such as the Inbox. */
export function addTaskOn({ id: parentId, rows }: DocumentRows, day: string): Written {
  const id = newId();
  const { position, changes } = placeAfter(parentId, rows, id, rows.at(-1)?.id ?? null);
  const value = { itemId: id, parentId, position, task: true, when: onlyOn(day) };
  return { id, changes: [...changes, change({ case: "itemCreate", value })] };
}

/** Starts something on the calendar, `at` some minutes into a day and that many minutes long. It
 *  belongs to a space without being a line on its page. */
export function addAt(
  spaceId: string,
  { day, at, minutes, timeZone }: { day: string; at: number; minutes: number; timeZone: string },
): Written {
  return addDated(
    spaceId,
    lasting({ starts: `${day}T${timeOfDay(at)}`, ends: "", timeZone }, minutes),
  );
}

/** Starts something on the calendar that lasts from a day to another. It belongs to a space without
 *  being a line on its page. */
export function addOver(spaceId: string, first: string, last: string): Written {
  return addDated(spaceId, endingOn(onlyOn(first), last));
}

function addDated(spaceId: string, when: WhenValue): Written {
  const id = newId();
  const value = { itemId: id, parentId: spaceId, when };
  return { id, changes: [change({ case: "itemCreate", value })] };
}

/** When something is once it's put on a day of the calendar of a time zone: `at` some minutes into
 *  it, without a time for null, or at the time it had when that's left out. */
export function putOn(
  when: WhenValue,
  { day, at, timeZone }: { day: string; at?: number | null; timeZone: string },
): WhenValue {
  const moved = movedTo(inTimeZone(when, timeZone), day);
  if (at === undefined) return moved;
  if (at === null) return withoutTime(moved);
  return { ...startingAt(moved, timeOfDay(at)), timeZone };
}

/** Moves one date of an item to `when`. Something that repeats keeps its other dates, unless they go
 *  by when it's done. A bill takes only the day, and is due on it from then on. */
export function moveDate(item: Item, date: OccurrenceValue, when: WhenValue): ChangeValue[] {
  if (item.budget) return moveDue(item, date.occurrence, dayOf(when.starts));
  return changeWhen({ is: "item", id: item.id, position: item.position, item }, when, date);
}

/** The same thing with its times written as a clock in a time zone shows them. */
export function inTimeZone(when: WhenValue, timeZone: string): WhenValue {
  return hasTime(when) ? { ...shownIn(when, timeZone), timeZone } : when;
}

/** Moves an item to a space: to the end of its page, or, when it was made on the calendar and isn't
 *  a task, to where it belongs without being a line. */
export function moveToSpace(item: Item, space: DocumentRows): ChangeValue[] {
  if (item.position !== "" || item.task || !item.when) return moveRowsToEnd(space, [item.id]);
  return [change({ case: "move", value: { id: item.id, parentId: space.id, position: "" } })];
}

/** Makes an item that was made on the calendar a line, the last on the page it belongs to, as a task
 *  is, for good. One that's a line already stays where it is. */
export function putOnPage(item: Item, page: DocumentRows): ChangeValue[] {
  return item.position === "" ? moveRowsToEnd(page, [item.id]) : [];
}

function onlyOn(day: string): WhenValue {
  return { starts: day, ends: "", timeZone: "" };
}
