import { addDays, daysBetween } from "./dates";
import { dayOf, lastDayOf, movedTo, timeOf, type WhenValue } from "./item";
import { minutesOf, timeOfDay } from "./time";

/** How long something lasts when it's given a time and nothing more, in minutes. */
export const usualLength = 60;

const wholeDay = 24 * 60;

/** The same thing starting another day, its last day moving along, or something new on that day. */
export function startingOn(when: WhenValue | null, day: string): WhenValue {
  return when ? movedTo(when, day) : { starts: day, ends: "", timeZone: "" };
}

/** The same thing starting at a time such as "19:00". It lasts as long as before, or
 *  `usualLength`. */
export function startingAt(when: WhenValue, time: string): WhenValue {
  const length = lengthOf(when) ?? usualLength + daysOver(when) * wholeDay;
  return lasting({ ...when, starts: `${dayOf(when.starts)}T${time}` }, length);
}

/** The same thing on its days alone. */
export function withoutTime({ starts, ends }: WhenValue): WhenValue {
  const [first, last] = [dayOf(starts), dayOf(ends)];
  return { starts: first, ends: last > first ? last : "", timeZone: "" };
}

/** How long something with a time lasts, in minutes, or null when it has no time to end at. */
export function lengthOf({ starts, ends }: WhenValue): number | null {
  if (timeOf(starts) === "" || timeOf(ends) === "") return null;
  const minutes = minutesOf(timeOf(ends)) - minutesOf(timeOf(starts));
  return daysBetween(dayOf(starts), dayOf(ends)) * wholeDay + minutes;
}

/** The moment something is over: when it ends, or `usualLength` after it starts when nothing says.
 *  What has no time to end at is over once its last day is. */
export function overAt(when: WhenValue): string {
  const { starts, ends } = when;
  if (timeOf(ends) !== "") return ends;
  if (timeOf(starts) !== "" && ends === "") return lasting(when, usualLength).ends;
  return `${addDays(lastDayOf(when), 1)}T00:00`;
}

/** The same thing, which starts at a time, ending this many minutes later. */
export function lasting(when: WhenValue, minutes: number): WhenValue {
  const until = minutesOf(timeOf(when.starts)) + minutes;
  const day = addDays(dayOf(when.starts), Math.floor(until / wholeDay));
  return { ...when, ends: `${day}T${timeOfDay(until % wholeDay)}` };
}

/** The same thing with another last day, or only on its first for null. A last day before its first
 *  becomes the day it starts too. */
export function endingOn(when: WhenValue, day: string | null): WhenValue {
  const first = dayOf(when.starts);
  if (day !== null && day < first) return endingOn(movedTo(withoutLastDay(when), day), null);
  const last = day ?? first;
  if (timeOf(when.starts) === "") return { ...when, ends: last > first ? last : "" };
  const length = (lengthOf(when) ?? usualLength) % wholeDay || usualLength;
  return lasting(when, daysBetween(first, last) * wholeDay + length);
}

function withoutLastDay(when: WhenValue): WhenValue {
  return endingOn(when, null);
}

function daysOver({ starts, ends }: WhenValue): number {
  return ends === "" ? 0 : daysBetween(dayOf(starts), dayOf(ends));
}
