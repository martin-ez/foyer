import { type ChangeValue, change, placeAfter } from "./actions";
import { moveDue } from "./budget-actions";
import { changeWhen } from "./dating";
import type { Item } from "./gen/foyer/documents/v1/item_pb";
import { newId } from "./id";
import { dayOf, movedTo, type WhenValue } from "./item";
import type { ChangedDate, OccurrenceValue } from "./series";
import { timeOfDay } from "./time";
import { shownIn, writtenAs } from "./time-zone";
import { endingOn, lasting, startingAt, withoutTime } from "./when";
import type { DocumentRows, Written } from "./writing";

/** Starts a task for a day, the last line of a space such as the Inbox. */
export function addTaskOn(space: DocumentRows, day: string): Written {
  return addDated(space, { task: true, when: onlyOn(day) });
}

/** Starts something on the calendar, `at` some minutes into a day and that many minutes long, the
 *  last line of a space such as the Inbox. */
export function addAt(
  space: DocumentRows,
  { day, at, minutes }: { day: string; at: number; minutes: number },
): Written {
  const starts = `${day}T${timeOfDay(at)}`;
  return addDated(space, { when: lasting({ starts, ends: "", timeZone: "" }, minutes) });
}

/** Starts something on the calendar that lasts from a day to another, the last line of a space such
 *  as the Inbox. */
export function addOver(space: DocumentRows, first: string, last: string): Written {
  return addDated(space, { when: endingOn(onlyOn(first), last) });
}

function addDated(
  { id: parentId, rows }: DocumentRows,
  values: { when: WhenValue; task?: boolean },
): Written {
  const id = newId();
  const { position, changes } = placeAfter(parentId, rows, id, rows.at(-1)?.id ?? null);
  const value = { itemId: id, parentId, position, ...values };
  return { id, changes: [...changes, change({ case: "itemCreate", value })] };
}

/** When something is once it's put on a day of the calendar, as a clock in `timeZone` shows it: `at`
 *  some minutes into it, without a time for null, or at the time it had when that's left out. */
export function putOn(
  when: WhenValue,
  { day, at, timeZone }: { day: string; at?: number | null; timeZone: string },
): WhenValue {
  const moved = movedTo(shownIn(when, timeZone), day);
  if (at === null) return withoutTime(moved);
  return writtenAs(when, at === undefined ? moved : startingAt(moved, timeOfDay(at)), timeZone);
}

/** Moves one date of an item to `when`. Something that repeats keeps its other dates, unless they go
 *  by when it's done, or get their first time from this one. A bill takes only the day, and is due on
 *  it from then on. */
export function moveDate(
  item: Item,
  date: OccurrenceValue,
  when: WhenValue,
  changed: Iterable<ChangedDate> = [],
): ChangeValue[] {
  if (item.budget) return moveDue(item, date.occurrence, dayOf(when.starts));
  const row = { is: "item", id: item.id, position: item.position, item } as const;
  return changeWhen(row, when, date, changed);
}

function onlyOn(day: string): WhenValue {
  return { starts: day, ends: "", timeZone: "" };
}
