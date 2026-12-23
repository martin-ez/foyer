import type { Item } from "../gen/foyer/documents/v1/item_pb";
import { newId } from "../id";
import { timeOfDay } from "../time";
import { type ChangeValue, change, placeAfter } from "./actions";
import { moveDue } from "./budget-actions";
import { changesOneDate, changeWhen } from "./dating";
import { dayOf, hasTime, movedTo, type WhenValue } from "./item";
import type { ChangedDate, OccurrenceValue } from "./series";
import { shownIn } from "./time-zone";
import { lasting, startingAt, withoutTime } from "./when";
import { type DocumentRows, moveToEnd, type Written } from "./writing";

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
  const id = newId();
  const when = lasting({ starts: `${day}T${timeOfDay(at)}`, ends: "", timeZone }, minutes);
  return {
    id,
    changes: [change({ case: "itemCreate", value: { itemId: id, parentId: spaceId, when } })],
  };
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

/** Puts an item back to when it was, given it and its changed dates from before `moveDate` moved the
 *  date `occurrence`, or `moveAll` moved them `all`. */
export function moveDateBack(
  item: Item,
  changed: Iterable<ChangedDate>,
  occurrence: string,
  all = false,
): ChangeValue[] {
  const itemId = item.id;
  const before = [...changed].find((date) => date.occurrence === occurrence)?.when;
  const value = { itemId, occurrence, ...(before ? { when: before } : {}) };
  const date = change({ case: "occurrenceSet", value });
  if (changesOneDate(item) && !all) return [date];
  const { when, repeat, repeatFrom } = item;
  return [
    change({ case: "itemSetWhen", value: { itemId, ...(when ? { when } : {}) } }),
    ...(repeat ? [change({ case: "itemSetRepeat", value: { itemId, repeat, repeatFrom } })] : []),
    ...(before ? [date] : []),
  ];
}

/** The same thing with its times written as a clock in a time zone shows them. */
export function inTimeZone(when: WhenValue, timeZone: string): WhenValue {
  return hasTime(when) ? { ...shownIn(when, timeZone), timeZone } : when;
}

/** Moves an item to a space: to the end of its page, or, when it was made on the calendar and isn't
 *  a task, to where it belongs without being a line. */
export function moveToSpace(item: Item, space: DocumentRows): ChangeValue[] {
  if (item.position !== "" || item.task || !item.when) return moveToEnd(space, item.id);
  return [change({ case: "move", value: { id: item.id, parentId: space.id, position: "" } })];
}

/** Makes an item that was made on the calendar a line, the last on the page it belongs to, as a task
 *  is, for good. One that's a line already stays where it is. */
export function putOnPage(item: Item, page: DocumentRows): ChangeValue[] {
  return item.position === "" ? moveToEnd(page, item.id) : [];
}

function onlyOn(day: string): WhenValue {
  return { starts: day, ends: "", timeZone: "" };
}
