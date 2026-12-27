import { type ChangeValue, change, type DocumentRow, turnIntoItem } from "./actions";
import { changeDue } from "./budget-actions";
import { type Habit, type Item, RepeatFrom } from "./gen/foyer/documents/v1/item_pb";
import { newId } from "./id";
import { dayOf, hasTime, movedTo, type WhenValue } from "./item";
import { onceRepeating, type Repeating } from "./repeating";
import {
  type ChangedDate,
  type OccurrenceValue,
  repeatsFromTick,
  type SeriesHistory,
} from "./series";

/** Changes when a row is, or takes its date away for null. A line of text becomes an item. What
 *  repeats changes only the date it's on now, `current`, unless that `timesAllDates`, and stops
 *  repeating without one. A budget item keeps a date, and is due on the new one from then on. */
export function changeWhen(
  row: DocumentRow,
  when: WhenValue | null,
  current: OccurrenceValue | null,
  changed: Iterable<ChangedDate> = [],
): ChangeValue[] {
  if (row.is === "line") {
    return when ? [...turnIntoItem(row.line, false), setsWhen(row.id, when)] : [];
  }
  const { item } = row;
  if (item.budget) {
    const due = item.when?.starts ?? "";
    return due && when ? changeDue(item, dayOf(when.starts), due) : [];
  }
  if (!when) {
    const stops = item.repeat === "" ? [] : [setsRepeat(item.id, "", RepeatFrom.UNSPECIFIED)];
    return item.when ? [...stops, setsWhen(item.id, null)] : stops;
  }
  if (!current || !changesOneDate(item)) return [setsWhen(item.id, when)];
  if (timesAllDates(item, when)) return changeTimes(item, when, current, changed);
  const { occurrence } = current;
  const usual = item.when && movedTo(item.when, occurrence);
  return [setsDate(item.id, occurrence, usual && isSame(usual, when) ? null : when)];
}

/** Whether changing when one date of an item is to `when` gives all its dates a time: it repeats, and
 *  has none so far. */
export function timesAllDates(item: Item, when: WhenValue): boolean {
  return changesOneDate(item) && !!item.when && !hasTime(item.when) && hasTime(when);
}

/** Gives all the dates of something that repeats the times that `when` gives the one it's on now,
 *  `current`. Only that one goes to another day with it. Those that moved to another day before stay
 *  there, and those that got times of their own keep them. */
export function changeTimes(
  { id, when: usual }: Item,
  when: WhenValue,
  { occurrence, when: before }: OccurrenceValue,
  changed: Iterable<ChangedDate>,
): ChangeValue[] {
  if (!usual) return [setsWhen(id, when)];
  const changes: ChangeValue[] = [];
  const isOnItsDay = dayOf(when.starts) === occurrence;
  if (!isOnItsDay) changes.push(setsDate(id, occurrence, when));
  else if (!isSame(before, movedTo(usual, occurrence))) {
    changes.push(setsDate(id, occurrence, null));
  }
  for (const { occurrence: other, when: moved } of changed) {
    if (other === occurrence || !moved) continue;
    const day = dayOf(moved.starts);
    if (isSame(moved, movedTo(usual, day))) changes.push(setsDate(id, other, movedTo(when, day)));
  }
  return [...changes, setsWhen(id, movedTo(when, dayOf(usual.starts)))];
}

/** Whether changing when something is changes one of its dates and leaves the others, which it never
 *  does in the Budget. */
export function changesOneDate(item: Item): boolean {
  return item.repeat !== "" && !item.budget && !repeatsFromTick(item);
}

/** Skips one date of something that repeats, and leaves the others. A date a task was ticked for is
 *  unticked first, since what was ticked stays on its day. A habit keeps the day it was done. */
export function skipDate(
  { id: itemId, habit }: Pick<Item, "id"> & { habit?: Habit | undefined },
  occurrence: string,
  { ticked = [] }: SeriesHistory,
  today: string,
): ChangeValue[] {
  const isTicked = [...ticked].includes(occurrence);
  return [
    ...(isTicked && !habit ? [changeTick(itemId, occurrence, false, today)] : []),
    change({ case: "occurrenceSet", value: { itemId, occurrence, skipped: true } }),
  ];
}

/** Makes a row repeat, or repeat some other way, as `onceRepeating` says, or stops it for null, which
 *  leaves it on the date it's on now. A line of text becomes an item. */
export function changeRepeat(
  row: DocumentRow,
  repeating: Repeating | null,
  current: OccurrenceValue | null,
  today: string,
): ChangeValue[] {
  const known = row.is === "item" ? row.item : null;
  const changes = row.is === "line" ? turnIntoItem(row.line, false) : [];
  const moves = (when: WhenValue) => {
    return known?.when && isSame(known.when, when) ? [] : [setsWhen(row.id, when)];
  };
  if (!repeating) {
    if (!known?.repeat) return [];
    const stays = current?.when ?? known.when;
    return [setsRepeat(row.id, "", RepeatFrom.UNSPECIFIED), ...(stays ? moves(stays) : [])];
  }
  const { when, repeat, repeatFrom } = onceRepeating(known, repeating, current, today);
  const isSo = known?.repeat === repeat && known.repeatFrom === repeatFrom;
  return [...changes, ...moves(when), ...(isSo ? [] : [setsRepeat(row.id, repeat, repeatFrom)])];
}

/** Ticks a task for an occurrence, as `occurrenceOf` gives it, or unticks it. */
export function changeTick(
  itemId: string,
  occurrence: string,
  ticked: boolean,
  today: string,
): ChangeValue {
  if (!ticked) return change({ case: "itemUntick", value: { itemId, occurrence } });
  return change({ case: "itemTick", value: { tickId: newId(), itemId, occurrence, today } });
}

/** Picks the icon of an item, or none for an empty one. */
export function changeIcon(itemId: string, icon: string): ChangeValue {
  return change({ case: "itemSetIcon", value: { itemId, icon } });
}

function isSame(one: WhenValue, other: WhenValue): boolean {
  return one.starts === other.starts && one.ends === other.ends && one.timeZone === other.timeZone;
}

function setsWhen(itemId: string, when: WhenValue | null): ChangeValue {
  return change({ case: "itemSetWhen", value: { itemId, ...(when ? { when } : {}) } });
}

function setsDate(itemId: string, occurrence: string, when: WhenValue | null): ChangeValue {
  const value = { itemId, occurrence, ...(when ? { when } : {}) };
  return change({ case: "occurrenceSet", value });
}

function setsRepeat(itemId: string, repeat: string, repeatFrom: RepeatFrom): ChangeValue {
  return change({ case: "itemSetRepeat", value: { itemId, repeat, repeatFrom } });
}
