import { addDays, daysBetween, isIsoDate } from "../dates";
import { RepeatFrom } from "../gen/foyer/documents/v1/item_pb";
import { nextDate, parseRepeat } from "../repeat";
import { isTimeOfDay } from "../time";

/** The most characters an item's title can have, counted as Unicode code points. */
export const titleLimit = 500;

/** Why an item can't have this title, as a sentence, or null if it can. It can be empty. */
export function titleProblem(title: string): string | null {
  if (Array.from(title).length <= titleLimit) return null;
  return `A title can't be longer than ${titleLimit} characters.`;
}

/** Why an item can't have this icon, as a sentence, or null if it can. It can be empty, for none,
 *  and an app that has no icon by a name shows the plain mark. */
export function iconProblem(icon: string): string | null {
  if (/^[a-z0-9-]{0,40}$/.test(icon)) return null;
  return "An icon's name is made of lowercase letters, digits and hyphens.";
}

/** When something is, as `When` stores it: a day, or a day and a time as written, for each end. */
export type WhenValue = { starts: string; ends: string; timeZone: string };

/** The day in a date, or in a date and time such as "2026-12-22T19:00". */
export function dayOf(moment: string): string {
  return moment.slice(0, 10);
}

/** The time in a date and time, such as "19:00", or empty for a date alone. */
export function timeOf(moment: string): string {
  return moment.slice(11);
}

/** Whether something has a time, which puts it on the calendar at an hour, rather than days alone. */
export function hasTime({ starts, ends }: WhenValue): boolean {
  return timeOf(starts) !== "" || timeOf(ends) !== "";
}

/** Why nothing can be then, as a sentence, or null if it can: `ends` is empty for something that
 *  ends the day it starts at no time given, and never before `starts`, and only times have a zone. */
export function whenProblem(when: WhenValue): string | null {
  const { starts, ends, timeZone } = when;
  if (!isMoment(starts) || (ends !== "" && !isMoment(ends))) {
    return "A date is a day, as in “2026-12-22”, or a day and a time, as in “2026-12-22T19:00”.";
  }
  if (ends !== "") {
    const sameDay = dayOf(ends) === dayOf(starts);
    if (sameDay && timeOf(ends) === "")
      return "Something that ends the day it starts has no last day.";
    if (dayOf(ends) < dayOf(starts) || (sameDay && timeOf(ends) < timeOf(starts))) {
      return "Something can't end before it starts.";
    }
  }
  if (timeZone === "") return null;
  if (!hasTime(when)) return "Only something with a time has a time zone.";
  return isTimeZone(timeZone) ? null : "There's no such time zone.";
}

/** The same thing on another day, lasting as long and at the same times. */
export function movedTo(when: WhenValue, day: string): WhenValue {
  const days = daysBetween(dayOf(when.starts), day);
  const moved = (moment: string) => addDays(dayOf(moment), days) + moment.slice(10);
  return {
    starts: moved(when.starts),
    ends: when.ends === "" ? "" : moved(when.ends),
    timeZone: when.timeZone,
  };
}

/** Why something then can't repeat by this rule, as a sentence, or null if it can. An empty rule is
 *  for something that doesn't. */
export function repeatProblem(
  repeat: string,
  repeatFrom: RepeatFrom,
  when: WhenValue | null,
): string | null {
  if (repeat === "") return null;
  if (!when) return "Something needs a date to repeat.";
  if (!parseRepeat(repeat)) return "Foyer can't repeat something by this rule.";
  if (repeatFrom === RepeatFrom.SCHEDULE || repeatFrom === RepeatFrom.TICK) return null;
  return "A rule must say where the next date comes from.";
}

/** When a repeating task is next once it's ticked on `today`, or null when its rule can't say. */
export function nextWhen(
  { when, repeat, repeatFrom }: { when: WhenValue; repeat: string; repeatFrom: RepeatFrom },
  today: string,
): WhenValue | null {
  const rule = parseRepeat(repeat);
  if (!rule) return null;
  const from = repeatFrom === RepeatFrom.TICK ? "completion" : "schedule";
  const next = nextDate(rule, from, dayOf(when.starts), today);
  return next === null ? null : movedTo(when, next);
}

/** The occurrence a tick on a task is for: the day of the first thing that repeats, among the task
 *  and what it's inside, given from the task outwards, or empty when none does. */
export function occurrenceOf(
  outwards: Iterable<{ repeat: string; when?: { starts: string } | undefined }>,
): string {
  for (const { repeat, when } of outwards) if (repeat !== "" && when) return dayOf(when.starts);
  return "";
}

/** The start of `title`, cut to at most `titleLimit` characters. */
export function limitTitle(title: string): string {
  return Array.from(title).slice(0, titleLimit).join("");
}

function isMoment(value: string): boolean {
  if (!isIsoDate(dayOf(value))) return false;
  return value.length === 10 || (value.charAt(10) === "T" && isTimeOfDay(timeOf(value)));
}

function isTimeZone(name: string): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/.test(name)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}
