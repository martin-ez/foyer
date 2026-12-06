import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { timeOf } from "../calendar/events";
import { describeTime, localToday } from "../page/calendar-date";
import { describeRepeatBriefly, repeatOf } from "./repeats";

/** A part of an item's second line in a list, overdue when it says since when a task is late. */
export type RowDetail = { text: string; overdue?: boolean };

/** What an item's second line in a list says, part by part: a task's date, or since when it's
 *  overdue, its time and how often it repeats; an event's days and times; nothing for a note.
 *  `today` is the device's own date. In Today, where every item is today's, today's date is left
 *  out rather than said. */
export function rowDetails(
  item: Item,
  { today, inToday = false, locale }: { today: string; inToday?: boolean; locale?: string },
): RowDetail[] {
  if (item.kind === ItemKind.EVENT) return eventDetails(item, today, inToday, locale);
  if (item.kind !== ItemKind.TASK) return [];
  const details: RowDetail[] = [];
  const overdue = item.date !== "" && item.date < today;
  if (overdue) details.push({ text: `since ${shortDay(item.date, locale)}`, overdue: true });
  else if (item.date === today) {
    if (!inToday) details.push({ text: "Today" });
  } else if (item.date !== "") details.push({ text: shortDay(item.date, locale) });
  if (item.time !== "" && !overdue) details.push({ text: clockOf(item.time, locale) });
  const repeat = describeRepeatBriefly(repeatOf(item));
  if (repeat) details.push({ text: repeat });
  return details;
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
  inToday: boolean,
  locale: string | undefined,
): RowDetail[] {
  const time = timeOf(event);
  if (!time) return [];
  const day = (date: string) =>
    date === today ? (inToday ? null : "Today") : shortDay(date, locale);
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
