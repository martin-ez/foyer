import { minutesOf } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { titleOf } from "../notebook/notes";
import { describeTime, localToday, weekdayOf } from "../page/calendar-date";
import { dayTitle } from "./calendar-title";
import { timeOf } from "./events";

/** The day a sticker is dropped on, with the time on its timeline, or null in its head. */
export type DroppedOn = { date: string; time: number | null };

/** Whether dragging an item's sticker on a calendar page moves the item: an event's always does,
 *  and a task's only on the task's date, as a done occurrence's stays on the day it was ticked. */
export function movesItsItem(item: Item, occurrence: string): boolean {
  return item.kind === ItemKind.EVENT || item.date === occurrence;
}

/** What the Calendar asks before moving an item to another day, as its question and what it says
 *  of where the item is now and what moves with it. */
export function moveToDayQuestion(
  item: Item,
  to: DroppedOn,
  locale?: string,
): { question: string; detail: string } {
  const event = item.kind === ItemKind.EVENT;
  const when =
    to.time === null
      ? event
        ? ", all day"
        : ", without a time"
      : to.time === startOf(item)
        ? ""
        : ` at ${describeTime(to.time, locale)}`;
  const also = event
    ? "It moves in Google Calendar too."
    : to.time === null
      ? `Without a time, it's on ${weekdayOf(to.date, locale)}'s list, not its page.`
      : null;
  const now = `It's ${whenItIs(item, locale)}.`;
  return {
    question: `Move “${titleOf(item, locale)}” to ${dayTitle(to.date, locale)}${when}?`,
    detail: also ? `${now} ${also}` : now,
  };
}

function whenItIs(item: Item, locale?: string): string {
  const day = (date: string) => dayTitle(date, locale);
  const time = timeOf(item);
  if (!time) {
    const at = item.time === "" ? "" : ` at ${describeTime(minutesOf(item.time), locale)}`;
    return `on ${day(item.date)}${at}`;
  }
  if (time.allDay) {
    const { startsOn, endsOn } = time;
    return startsOn === endsOn
      ? `on ${day(startsOn)}, all day`
      : `from ${day(startsOn)} to ${day(endsOn)}`;
  }
  const first = localToday(new Date(time.startsAt));
  const last = localToday(new Date(Math.max(time.endsAt - 1, time.startsAt)));
  const at = describeTime(startOf(item) ?? 0, locale);
  return first === last
    ? `on ${day(first)} at ${at}`
    : `from ${day(first)} at ${at} to ${day(last)}`;
}

function startOf(item: Item): number | null {
  const time = timeOf(item);
  if (!time) return item.time === "" ? null : minutesOf(item.time);
  if (time.allDay) return null;
  const starts = new Date(time.startsAt);
  return starts.getHours() * 60 + starts.getMinutes();
}
