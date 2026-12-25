import { Code } from "@connectrpc/connect";
import {
  addDays,
  dayOf,
  endingOn,
  isIsoDate,
  isTimeOfDay,
  lastDayOf,
  movedTo,
  type OccurrenceValue,
  parseRepeat,
  type Repeating,
  repeatsFromTick,
  repeatsOn,
  shownIn,
  startingAt,
  startingOn,
  timeOf,
  type WhenValue,
  withoutTime,
  writtenAs,
} from "@foyer/shared";
import type { Dating } from "@foyer/shared/gen/foyer/api/v1/item_pb";
import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { MemberView } from "../member-view";
import { CallRefusal } from "./answering";
import { dayWords, nameOf } from "./naming";

/** Refuses dates and times that aren't written as such, or that ask for two things at once. */
export function checkDating(dating: Dating | undefined): void {
  if (!dating) return;
  const { date, time, lastDay, endTime, repeat, afterTick, noDate, noTime, noRepeat } = dating;
  for (const day of [date, lastDay]) if (day !== "") checkDay(day);
  for (const each of [time, endTime]) {
    if (each === "" || isTimeOfDay(each)) continue;
    throw mistyped(`“${each}” isn't a time. Write it as in 09:30 or 19:00.`);
  }
  if (repeat !== "" && !parseRepeat(repeat)) {
    throw mistyped(
      `“${repeat}” isn't a way Foyer can repeat something. Write a rule as in FREQ=WEEKLY;BYDAY=TU,FR or FREQ=MONTHLY;INTERVAL=2.`,
    );
  }
  const setsAny = [date, time, lastDay, endTime, repeat].some((each) => each !== "");
  if (noDate && (setsAny || afterTick)) {
    throw mistyped("It can't lose its date and get one at once.");
  }
  if (noTime && (time !== "" || endTime !== "")) {
    throw mistyped("It can't lose its time and get one at once.");
  }
  if (noRepeat && (repeat !== "" || afterTick)) {
    throw mistyped("It can't stop repeating and repeat at once.");
  }
  if (afterTick && repeat === "") {
    throw mistyped(
      "Counting from the day it's ticked is a part of how it repeats, so say that too.",
    );
  }
}

/** Whether a call asks for any change to when something is or how it repeats. */
export function asksForDates(dating: Dating | undefined): boolean {
  if (!dating) return false;
  const { $typeName: _, $unknown: __, ...values } = dating;
  return Object.values(values).some((value) => value !== "" && value !== false);
}

/** When something is to be, from when it `was`: null for no date, or undefined when that isn't to
 *  change. Times are asked for as the member's clock shows them. */
export function whenAsked(
  view: MemberView,
  { date, time, lastDay, endTime, noDate, noTime }: Dating,
  was: WhenValue | null,
): WhenValue | null | undefined {
  if (noDate) return null;
  if (!noTime && [date, time, lastDay, endTime].every((each) => each === "")) return undefined;
  const { timeZone } = view.clock;
  const known = was && shownIn(was, timeZone);
  if (!known && date === "") throw impossible("It has no date, so say which day it's on too.");
  let when = date === "" && known ? known : startingOn(known, date);
  if (noTime) when = withoutTime(when);
  if (time !== "") when = startingAt(when, time);
  if (lastDay !== "") {
    if (lastDay < dayOf(when.starts)) {
      throw mistyped(`Its last day, ${lastDay}, is before the day it starts.`);
    }
    when = endingOn(when, lastDay);
  }
  if (endTime !== "") when = endingAt(when, lastDay || lastDayOf(when), endTime);
  return writtenAs(was, when, timeZone);
}

/** How something is to repeat: null to stop, or undefined when that isn't to change. */
export function repeatingAsked(dating: Dating): Repeating | null | undefined {
  if (dating.noRepeat) return null;
  const rule = dating.repeat === "" ? null : parseRepeat(dating.repeat);
  return rule ? { rule, fromTick: dating.afterTick } : undefined;
}

/** The date of something that repeats that's on a day, whether it's usual or was moved there. Refused
 *  when it has none then. */
export function dateOn(view: MemberView, item: Item, day: string): OccurrenceValue {
  checkDay(day);
  const name = nameOf(view, item);
  if (item.repeat === "" || !item.when) {
    throw impossible(`${name} doesn't repeat, so it has no single dates.`);
  }
  const current = view.currentOf(item);
  const startsThen = (when: WhenValue) => dayOf(shownIn(when, view.clock.timeZone).starts) === day;
  if (repeatsFromTick(item)) {
    if (current && (current.occurrence === day || startsThen(current.when))) return current;
    throw impossible(
      `The next date of ${name} is counted from the day it's ticked, so only the one it's on now is known.`,
    );
  }
  const changed = [...(view.historyOf(item.id).changed ?? [])];
  const usual = changed.find(({ occurrence }) => occurrence === day);
  const isOn = repeatsOn(item, day) && !usual?.skipped;
  const movedHere = changed.find(({ when, skipped }) => when && !skipped && startsThen(when));
  if (isOn && !usual?.when) return { occurrence: day, when: movedTo(item.when, day) };
  if (movedHere?.when) return { occurrence: movedHere.occurrence, when: movedHere.when };
  if (isOn && usual?.when) return { occurrence: day, when: usual.when };
  throw impossible(`${name} isn't on ${dayWords(day, view.clock.today)}.`);
}

/** Refuses a day that isn't written as such. */
export function checkDay(day: string): void {
  if (isIsoDate(day)) return;
  throw mistyped(`“${day}” isn't a day. Write it as in 2026-12-24.`);
}

function endingAt(when: WhenValue, last: string, time: string): WhenValue {
  const starts = timeOf(when.starts);
  if (starts === "") throw impossible("It has no time it starts at, so say that too.");
  const first = dayOf(when.starts);
  if (last > first) return { ...when, ends: `${last}T${time}` };
  return { ...when, ends: `${time > starts ? first : addDays(first, 1)}T${time}` };
}

function mistyped(why: string): CallRefusal {
  return new CallRefusal(Code.InvalidArgument, why);
}

function impossible(why: string): CallRefusal {
  return new CallRefusal(Code.FailedPrecondition, why);
}
