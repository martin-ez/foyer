import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { isBill } from "../budget/bills";
import { timeOf } from "../calendar/events";
import { describeTime, localToday } from "../page/calendar-date";
import { describeRepeatBriefly, repeatOf } from "./repeats";

/** A part of an item's second line in a list, overdue when it says since when a task is late. */
export type RowDetail = { text: string; overdue?: boolean };

/** What an item's second line in a list says, part by part: a task's date, or since when it's
 *  overdue, its time and repeat; a bill paid by hand's date, or since when it's overdue, and "by
 *  hand"; an event's days and times. `today` is the device's date. A list of one `day`, such as
 *  Today's, leaves that day's date out, since every item there is on it. */
export function rowDetails(
  item: Item,
  { today, day, locale }: { today: string; day?: string; locale?: string },
): RowDetail[] {
  if (item.kind === ItemKind.EVENT) return eventDetails(item, today, day, locale);
  if (isBill(item)) return [...dateDetails(item, today, day, locale), { text: "by hand" }];
  if (item.kind !== ItemKind.TASK) return [];
  const details = dateDetails(item, today, day, locale);
  const overdue = details.some((detail) => detail.overdue);
  if (item.time !== "" && !overdue) details.push({ text: clockOf(item.time, locale) });
  const repeat = describeRepeatBriefly(repeatOf(item));
  if (repeat) details.push({ text: repeat });
  return details;
}

function dateDetails(
  item: Item,
  today: string,
  day: string | undefined,
  locale: string | undefined,
): RowDetail[] {
  const date = item.date === day ? "" : item.date;
  if (date === "") return [];
  if (date < today) return [{ text: `since ${shortDay(date, locale)}`, overdue: true }];
  return [{ text: date === today ? "Today" : shortDay(date, locale) }];
}

/** A day as an item's second line says it, such as "Fri 4 Dec", in the device's language unless
 *  `locale` says otherwise. */
export function shortDay(date: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(dayOf(date));
}

function eventDetails(
  event: Item,
  today: string,
  listDay: string | undefined,
  locale: string | undefined,
): RowDetail[] {
  const time = timeOf(event);
  if (!time) return [];
  const day = (date: string) =>
    date === listDay ? null : date === today ? "Today" : shortDay(date, locale);
  if (time.allDay) {
    if (time.startsOn === time.endsOn) {
      const on = day(time.startsOn);
      return [{ text: "All day" }, ...(on ? [{ text: on }] : [])];
    }
    return [
      { text: "All day" },
      { text: `${dayAndMonth(time.startsOn, locale)} – ${dayAndMonth(time.endsOn, locale)}` },
    ];
  }
  const clock = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
  const startsOn = localToday(new Date(time.startsAt));
  const endsOn = localToday(new Date(time.endsAt));
  const from = clock.format(time.startsAt);
  const to = clock.format(time.endsAt);
  if (startsOn !== endsOn) {
    return [{ text: `${shortDay(startsOn, locale)} ${from} – ${shortDay(endsOn, locale)} ${to}` }];
  }
  const on = day(startsOn);
  return [...(on ? [{ text: on }] : []), { text: `${from} – ${to}` }];
}

function dayAndMonth(date: string, locale: string | undefined): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" }).format(dayOf(date));
}

function clockOf(time: string, locale: string | undefined): string {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return describeTime(hours * 60 + minutes, locale);
}

function dayOf(date: string): Date {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}
