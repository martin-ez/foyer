import { timestampMs } from "@bufbuild/protobuf/wkt";
import {
  dayOf,
  lastDayOf,
  occurrencesBetween,
  shownIn,
  showsOnDays,
  timeOf,
} from "@foyer/shared/documents";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Clock, HouseholdView } from "./view";

/** Whether an item is on Today: anything that's on today, but for what the household pays
 *  automatically, and a task from before that nobody has ticked. */
export function isOnToday(view: HouseholdView, item: Item, clock: Clock): boolean {
  if (!item.when || !showsOnDays(item)) return false;
  const { today, timeZone } = clock;
  const isOn = occurrencesBetween(item, view.historyOf(item.id), {
    from: today,
    to: today,
    timeZone,
  });
  if (isOn.length > 0) return true;
  const current = item.task ? view.currentOf(item, clock) : null;
  if (!current || lastDayOf(shownIn(current.when, timeZone)) >= today) return false;
  return !view.ticksOf(item.id).some(({ occurrence }) => occurrence === current.occurrence);
}

/** The ids of what's on Today, in order: what's late, then what has a time, then the rest. What was
 *  ticked `since` the list opened, in milliseconds since 1970, stays. */
export function onToday(view: HouseholdView, clock: Clock, since: number): string[] {
  const isTickedHere = (item: Item) =>
    item.task &&
    view.ticksOf(item.id).some(({ doneAt, occurrence }) => {
      const day = dayOf(occurrence || (item.when?.starts ?? ""));
      return doneAt && timestampMs(doneAt) >= since && day <= clock.today;
    });
  const items = [...view.rows.item.values()].filter(
    (item) => item.when && (isOnToday(view, item, clock) || isTickedHere(item)),
  );
  return items
    .map((item) => {
      const when = view.currentOf(item, clock)?.when;
      const starts = when ? shownIn(when, clock.timeZone).starts : "";
      const isLate = dayOf(starts) < clock.today;
      return { id: item.id, rank: isLate ? 0 : timeOf(starts) ? 1 : 2, starts };
    })
    .sort(
      (one, other) =>
        one.rank - other.rank || compare(one.starts, other.starts) || compare(one.id, other.id),
    )
    .map(({ id }) => id);
}

/** What's on each of the coming days, up to `last`, leaving out the days with nothing, and what the
 *  household pays automatically. */
export function comingDays(
  view: HouseholdView,
  { today, timeZone }: Clock,
  last: string,
): { day: string; ids: string[] }[] {
  const days = new Map<string, { id: string; time: string }[]>();
  for (const item of view.rows.item.values()) {
    if (!item.when || !showsOnDays(item)) continue;
    const history = view.historyOf(item.id);
    for (const { when } of occurrencesBetween(item, history, { from: today, to: last, timeZone })) {
      const { starts } = shownIn(when, timeZone);
      const day = dayOf(starts) < today ? today : dayOf(starts);
      days.set(day, [...(days.get(day) ?? []), { id: item.id, time: timeOf(starts) || "24" }]);
    }
  }
  return [...days]
    .sort(([one], [other]) => compare(one, other))
    .map(([day, found]) => ({
      day,
      ids: found.sort((a, b) => compare(a.time, b.time) || compare(a.id, b.id)).map(({ id }) => id),
    }));
}

function compare(one: string, other: string): number {
  return one < other ? -1 : one > other ? 1 : 0;
}
