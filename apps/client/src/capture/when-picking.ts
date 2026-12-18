import {
  daysBetween,
  firstDayOfWeek,
  isIsoDate,
  isTimeOfDay,
  minutesOf,
  weeksIn,
} from "@foyer/shared";
import type { EventTimeDraft } from "../calendar/events";
import { addDays, addMonths, monthOf } from "../page/calendar-date";
import { chooseFrequency, type Frequency, type RepeatChoice, sameRepeat } from "../tasks/repeats";

/** The most dots under a day or a month, however much is on it. */
export const mostDots = 3;

/** A month's days as the picker lays them out: a row for each week it touches, Monday first, with
 *  null for each day of the months before and after it. */
export function monthGrid(month: string): (string | null)[][] {
  const monday = firstDayOfWeek(`${month}-01`);
  return Array.from({ length: weeksIn(month) }, (_, week) =>
    Array.from({ length: 7 }, (_, index) => {
      const day = addDays(monday, week * 7 + index);
      return monthOf(day) === month ? day : null;
    }),
  );
}

/** The twelve months of `year`, as "2026-01" to "2026-12". */
export function monthsOf(year: number): string[] {
  return Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, "0")}`);
}

/** How many dots go under a day with `count` things on it: one each, up to `mostDots`. */
export function dotsForDay(count: number): number {
  return Math.min(Math.max(count, 0), mostDots);
}

/** How many dots go under a month with `count` things on it, saying how much is on it: one for a
 *  few, two for more than five, three for more than fifteen. */
export function dotsForMonth(count: number): number {
  if (count <= 0) return 0;
  if (count <= 5) return 1;
  if (count <= 15) return 2;
  return 3;
}

/** The day a capture from the Calendar's week or month starts on: the day picked on the month,
 *  and on the week the first of its days that isn't past, or none once they all are. */
export function captureDayOf(span: "week" | "month", date: string, today: string): string | null {
  if (span === "month") return date;
  const monday = firstDayOfWeek(date);
  const first = monday < today ? today : monday;
  return first <= addDays(monday, 6) ? first : null;
}

/** The month the picker opens on: the one holding the day picked, else today's. */
export function openingMonth(picked: string, today: string): string {
  return monthOf(picked === "" ? today : picked);
}

/** The month or year `steps` on from `shown`, by what the picker shows. */
export function stepShown(shown: string, steps: number): string {
  if (shown.length === 4) return String(Number(shown) + steps);
  return monthOf(addMonths(`${shown}-01`, steps));
}

/** One of the ways to repeat the Repeat list offers, worded from the day picked. */
export type RepeatOffer = { label: string; choice: RepeatChoice };

const offered: (Frequency | null)[] = [null, "daily", "weekly", "monthly", "yearly"];

/** The ways to repeat a task on `date` that the Repeat list offers, each worded from that day:
 *  never, every day, every week on its weekday, every month on its day, and every year on its day
 *  and month, all following the schedule. */
export function repeatOffers(date: string, locale?: string): RepeatOffer[] {
  const never: RepeatChoice = { rule: null, from: "schedule" };
  return offered.map((frequency) => ({
    label: offerLabel(frequency, date, locale),
    choice: chooseFrequency(never, frequency, date),
  }));
}

function offerLabel(frequency: Frequency | null, date: string, locale?: string): string {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const at = new Date(year, month - 1, day);
  switch (frequency) {
    case null:
      return "Never";
    case "daily":
      return "Every day";
    case "weekly":
      return `Every week on ${new Intl.DateTimeFormat(locale, { weekday: "long" }).format(at)}`;
    case "monthly":
      return `Every month on the ${ordinal(day)}`;
    case "yearly":
      return `Every year on ${new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }).format(at)}`;
  }
}

/** A day of the month as an English ordinal, such as "1st", "2nd", "15th" or "22nd". */
export function ordinal(day: number): string {
  const tens = day % 100;
  if (tens >= 11 && tens <= 13) return `${day}th`;
  return `${day}${["th", "st", "nd", "rd"][day % 10] ?? "th"}`;
}

/** Which of the `offers` is `choice`, or null when it's a way of its own, made with Custom. */
export function offerOf(offers: readonly RepeatOffer[], choice: RepeatChoice): RepeatOffer | null {
  return offers.find((offer) => sameRepeat(offer.choice, choice)) ?? null;
}

/** What the Repeat button under the month says once a task repeats, such as "Weekly", or "Every 3
 *  days" for more than one, or "Repeat" while it doesn't. */
export function repeatTitle({ rule }: RepeatChoice): string {
  if (!rule) return "Repeat";
  if (rule.interval !== 1) return `Every ${rule.interval} ${units[rule.frequency]}`;
  return { daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" }[rule.frequency];
}

const units: Record<Frequency, string> = {
  daily: "days",
  weekly: "weeks",
  monthly: "months",
  yearly: "years",
};

/** How a task repeats once its day moves from `was` to `now`: a way worded from its day, as the
 *  Repeat list offers, is worded again from the new day, so a weekly task moved to Thursday repeats
 *  on Thursdays; a way made with Custom stays as it is. */
export function repeatOnNewDay(choice: RepeatChoice, was: string, now: string): RepeatChoice {
  if (!choice.rule || was === "" || now === "" || was === now) return choice;
  const worded = offerOf(repeatOffers(was), choice);
  return worded ? chooseFrequency(choice, choice.rule.frequency, now) : choice;
}

/** A month's name in short, such as "Jan", as the year prints it. */
export function shortMonth(month: string, locale?: string): string {
  const [year = 0, number = 1] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { month: "short" }).format(new Date(year, number - 1, 1));
}

/** The weekdays' first letters, Monday first, as printed over a month's days, such as "M". */
export function weekdayLetters(locale?: string): string[] {
  const monday = new Date(2024, 0, 1);
  const format = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  return Array.from({ length: 7 }, (_, index) =>
    format.format(new Date(monday.getFullYear(), 0, 1 + index)),
  );
}

/** An event's days and times moved to start on `date`, its last day moving with it so it lasts as
 *  long as it did. */
export function eventOnDay(draft: EventTimeDraft, date: string): EventTimeDraft {
  if (!isIsoDate(draft.startsOn) || !isIsoDate(draft.endsOn) || !isIsoDate(date)) {
    return { ...draft, startsOn: date, endsOn: date };
  }
  const length = daysBetween(draft.startsOn, draft.endsOn);
  return { ...draft, startsOn: date, endsOn: addDays(date, Math.max(length, 0)) };
}

/** An event's days and times starting at `time` instead, as in 19:00, its end following its start
 *  so it lasts as long as it did, or an hour when its end didn't say. */
export function eventStartingAt(draft: EventTimeDraft, time: string): EventTimeDraft {
  if (!isTimeOfDay(time) || !isIsoDate(draft.startsOn)) return { ...draft, startTime: time };
  const length =
    isTimeOfDay(draft.startTime) && isTimeOfDay(draft.endTime) && isIsoDate(draft.endsOn)
      ? daysBetween(draft.startsOn, draft.endsOn) * minutesInDay +
        minutesOf(draft.endTime) -
        minutesOf(draft.startTime)
      : minutesInHour;
  const ends = minutesOf(time) + Math.max(length, 0);
  return {
    ...draft,
    startTime: time,
    endsOn: addDays(draft.startsOn, Math.floor(ends / minutesInDay)),
    endTime: clock(ends % minutesInDay),
  };
}

/** An event's days and times ending at `time` instead, on its first day, or on the next when that
 *  time isn't after its start, as an evening's event that ends past midnight. An event that lasts
 *  more days, such as a trip, keeps its last day. */
export function eventEndingAt(draft: EventTimeDraft, time: string): EventTimeDraft {
  if (
    !isTimeOfDay(time) ||
    !isTimeOfDay(draft.startTime) ||
    !isIsoDate(draft.startsOn) ||
    lastsDays(draft)
  ) {
    return { ...draft, endTime: time };
  }
  const overnight = minutesOf(time) <= minutesOf(draft.startTime);
  return {
    ...draft,
    endsOn: overnight ? addDays(draft.startsOn, 1) : draft.startsOn,
    endTime: time,
  };
}

/** An event's days and times ending on `date` instead, the day it's last on, which is never
 *  before its first. */
export function eventEndingOn(draft: EventTimeDraft, date: string): EventTimeDraft {
  return { ...draft, endsOn: date < draft.startsOn ? draft.startsOn : date };
}

/** Whether an event goes on past the day after its first, or into that day past the time it
 *  started, more than an evening running past midnight does. */
function lastsDays({ startsOn, endsOn, startTime, endTime }: EventTimeDraft): boolean {
  if (!isIsoDate(endsOn)) return false;
  const days = daysBetween(startsOn, endsOn);
  if (days !== 1) return days > 1;
  return isTimeOfDay(endTime) && minutesOf(endTime) > minutesOf(startTime);
}

const minutesInHour = 60;
const minutesInDay = 24 * minutesInHour;

function clock(minutes: number): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${two(Math.floor(minutes / minutesInHour))}:${two(minutes % minutesInHour)}`;
}

/** The next whole hour after `now`, by the device's clock, as in 15:00 at 14:20, or 00:00 after
 *  23:00. */
export function nextWholeHour(now = new Date()): string {
  return clock(((now.getHours() + 1) % 24) * minutesInHour);
}
