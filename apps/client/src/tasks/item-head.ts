import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { timeOf } from "../calendar/events";
import { describeTime, localToday } from "../page/calendar-date";
import { describeRepeatBriefly, repeatOf } from "./repeats";

/** What the head of an item's document says under its title, in the device's language unless
 *  `locale` says otherwise: a task's day and its time, or "any time", and how often it repeats, or
 *  that it has no date; an event's days and times. */
export function headLine(item: Item, locale?: string): string {
  if (item.kind === ItemKind.EVENT) return eventLine(item, locale);
  if (item.date === "") return "No date · add details";
  const time = item.time === "" ? "any time" : clockOf(item.time, locale);
  const repeat = describeRepeatBriefly(repeatOf(item));
  return [longDay(item.date, locale), time, ...(repeat ? [repeat] : [])].join(" · ");
}

/** A day as the head of an item's document says it, such as "Sat 12 December". */
export function longDay(date: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "long",
  }).format(dayOf(date));
}

function eventLine(event: Item, locale: string | undefined): string {
  const time = timeOf(event);
  if (!time) return "No date";
  if (time.allDay) {
    const days =
      time.startsOn === time.endsOn
        ? longDay(time.startsOn, locale)
        : `${longDay(time.startsOn, locale)} – ${longDay(time.endsOn, locale)}`;
    return `${days} · all day`;
  }
  const clock = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" });
  const startsOn = localToday(new Date(time.startsAt));
  const endsOn = localToday(new Date(time.endsAt));
  const from = clock.format(time.startsAt);
  const to = clock.format(time.endsAt);
  if (startsOn !== endsOn) {
    return `${longDay(startsOn, locale)} ${from} – ${longDay(endsOn, locale)} ${to}`;
  }
  return `${longDay(startsOn, locale)} · ${from} – ${to}`;
}

function clockOf(time: string, locale: string | undefined): string {
  const [hours = 0, minutes = 0] = time.split(":").map(Number);
  return describeTime(hours * 60 + minutes, locale);
}

function dayOf(date: string): Date {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(year, month - 1, day);
}
