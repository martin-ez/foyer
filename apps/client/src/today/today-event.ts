import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { timeOf, todayEvents } from "../calendar/events";

/** How soon an event has to start to be shown in place of the one on now, in milliseconds. */
const soon = 30 * 60 * 1000;

/** The one event Today shows at `now`, and whether it's on now, next, or all day. */
export type TodayEvent = { event: Item; when: "now" | "next" | "all day" };

/** The one event Today shows at `now`, by the device's clock and time zone: the next event with
 *  times to start today when it starts within 30 minutes; otherwise the one on now that started
 *  last; otherwise the next to start today; otherwise the first all-day event today. Null when
 *  today has none of them. */
export function eventTodayShows(items: Iterable<Item>, now = new Date()): TodayEvent | null {
  const at = now.getTime();
  const timed: { event: Item; startsAt: number; endsAt: number }[] = [];
  let allDay: Item | undefined;
  for (const event of todayEvents(items, now)) {
    const time = timeOf(event);
    if (!time) continue;
    if (time.allDay) allDay ??= event;
    else timed.push({ event, startsAt: time.startsAt, endsAt: time.endsAt });
  }
  const next = timed.find(({ startsAt }) => startsAt > at);
  const on = timed.filter(({ startsAt, endsAt }) => startsAt <= at && at < endsAt).at(-1);
  if (next && (!on || next.startsAt - at <= soon)) return { event: next.event, when: "next" };
  if (on) return { event: on.event, when: "now" };
  return allDay ? { event: allDay, when: "all day" } : null;
}
