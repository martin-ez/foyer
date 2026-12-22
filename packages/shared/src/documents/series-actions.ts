import { addDays } from "../dates";
import type { Item, ItemCreate } from "../gen/foyer/documents/v1/item_pb";
import { newId } from "../id";
import { datesBefore, type SeriesRule } from "../repeat";
import { type ChangeValue, change, type DocumentRow, placeAfter } from "./actions";
import { dayOf, movedTo, type WhenValue } from "./item";
import { formatRepeat, moveDates, parseRepeat } from "./repeat";
import { type ChangedDate, currentOccurrence, repeatsFromTick, repeatsOn } from "./series";

/** Moves every date of something that repeats as one of them moves to `when`: its days, its times and
 *  how long it lasts. If that date had moved on its own before, it's back among the others. */
export function moveAll(
  item: Item,
  changed: Iterable<ChangedDate>,
  occurrence: string,
  when: WhenValue,
): ChangeValue[] {
  const itemId = item.id;
  const changes: ChangeValue[] = [];
  for (const date of changed) {
    if (date.occurrence !== occurrence || !date.when) continue;
    changes.push(change({ case: "occurrenceSet", value: { itemId, occurrence } }));
  }
  const rule = parseRepeat(item.repeat);
  if (!rule || !item.when || repeatsFromTick(item)) {
    return [...changes, change({ case: "itemSetWhen", value: { itemId, when } })];
  }
  const moved = moveDates(rule, dayOf(item.when.starts), occurrence, dayOf(when.starts));
  const first = movedTo(when, moved.start);
  changes.push(change({ case: "itemSetWhen", value: { itemId, when: first } }));
  const repeat = formatRepeat(moved.rule);
  if (repeat !== item.repeat) {
    const { repeatFrom } = item;
    changes.push(change({ case: "itemSetRepeat", value: { itemId, repeat, repeatFrom } }));
  }
  return changes;
}

/** Moves one date of something that repeats to `when`, and all later ones with it, by ending it before
 *  that date and starting another, with an empty document, whose id this gives. Later moves and skips
 *  stay where the new one is on the same day. From the first date on, it's the same as moving all. */
export function changeLaterOnes(
  item: Item,
  changed: Iterable<ChangedDate>,
  occurrence: string,
  when: WhenValue,
  rows: readonly DocumentRow[],
): { id: string; changes: ChangeValue[] } {
  const rule = parseRepeat(item.repeat);
  const start = item.when ? dayOf(item.when.starts) : occurrence;
  if (!rule || occurrence <= start || repeatsFromTick(item)) {
    return { id: item.id, changes: moveAll(item, changed, occurrence, when) };
  }
  const { count, ...endless } = rule;
  const ended = formatRepeat({ ...endless, until: addDays(occurrence, -1) } as SeriesRule);
  const later = moveDates(rule, occurrence, occurrence, dayOf(when.starts)).rule;
  const repeat = formatRepeat(withoutDates(later, datesBefore(rule, start, occurrence)));
  const { repeatFrom, task } = item;
  const { id, changes } = beside(item, rows, { when, repeat, repeatFrom });
  changes.unshift(
    change({ case: "itemSetRepeat", value: { itemId: item.id, repeat: ended, repeatFrom } }),
  );
  const series = { task, when, repeat, repeatFrom };
  for (const { occurrence: day, when: moved, skipped } of changed) {
    if (day <= occurrence || !(moved || skipped) || !repeatsOn(series, day)) continue;
    const value = { itemId: id, occurrence: day, ...(moved ? { when: moved } : { skipped }) };
    changes.push(change({ case: "occurrenceSet", value }));
  }
  return { id, changes };
}

/** Makes one date of something that repeats an item of its own, as renaming it or writing in it does,
 *  with the same title, mark and icon and an empty document. Gives the id it takes. */
export function ownItem(
  item: Item,
  changed: Iterable<ChangedDate>,
  occurrence: string,
  rows: readonly DocumentRow[],
): { id: string; changes: ChangeValue[] } {
  const moved = [...changed].find((date) => date.occurrence === occurrence)?.when;
  const when = moved ?? (item.when && movedTo(item.when, occurrence));
  return beside(item, rows, { ...(when ? { when } : {}), seriesId: item.id, occurrence });
}

/** Makes an item a task. One that repeats goes on from its current date, so the dates that passed
 *  before it was a task aren't late. */
export function makeTask(
  item: Item,
  changed: Iterable<ChangedDate>,
  today: string,
  timeZone: string,
): ChangeValue[] {
  const itemId = item.id;
  const changes = [change({ case: "itemSetTask", value: { itemId, task: true } })];
  const rule = parseRepeat(item.repeat);
  const current = currentOccurrence(item, { changed }, today, timeZone);
  if (item.task || !item.when || !rule || !current) return changes;
  const start = dayOf(item.when.starts);
  if (current.occurrence <= start) return changes;
  const when = movedTo(item.when, current.occurrence);
  changes.push(change({ case: "itemSetWhen", value: { itemId, when } }));
  if (rule.count !== undefined) {
    const passed = datesBefore(rule, start, current.occurrence);
    const repeat = formatRepeat(withoutDates(rule, passed));
    const { repeatFrom } = item;
    changes.push(change({ case: "itemSetRepeat", value: { itemId, repeat, repeatFrom } }));
  }
  return changes;
}

function withoutDates(rule: SeriesRule, dates: number): SeriesRule {
  return rule.count === undefined ? rule : { ...rule, count: rule.count - dates };
}

function beside(
  item: Item,
  rows: readonly DocumentRow[],
  values: Partial<Pick<ItemCreate, "repeat" | "repeatFrom" | "seriesId" | "occurrence">> & {
    when?: WhenValue;
  },
): { id: string; changes: ChangeValue[] } {
  const id = newId();
  const { parentId, title, task, icon } = item;
  const { position, changes } =
    item.position === "" ? { position: "", changes: [] } : placeAfter(parentId, rows, id, item.id);
  const value = { itemId: id, parentId, position, title, task, icon, ...values };
  changes.push(change({ case: "itemCreate", value }));
  return { id, changes };
}
