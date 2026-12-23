import { shownIn, type WhenValue, whenProblem } from "@foyer/shared/documents";
import type { TodaysItem } from "./today";

/** When something from one moment to another is, both in milliseconds since 1970, as a clock in a
 *  time zone shows it. In UTC when that clock can't say it, as in the hour it shows twice. */
export function whenBetween(startsAt: number, endsAt: number, timeZone: string): WhenValue {
  const utc = { starts: clockInUtc(startsAt), ends: clockInUtc(endsAt), timeZone: "UTC" };
  if (whenProblem({ ...utc, timeZone }) !== null) return utc;
  const there = { ...shownIn(utc, timeZone), timeZone };
  return whenProblem(there) === null && sameWhen(there, utc) ? there : utc;
}

/** When one of today's events is, for a space whose calendar is in a time zone. */
export function whenOfEvent(event: TodaysItem, timeZone: string): WhenValue | null {
  const { starts_on, ends_on, starts_at, ends_at } = event;
  if (starts_on !== null) return whenOnDays(starts_on, ends_on ?? starts_on);
  if (starts_at === null) return null;
  return whenBetween(starts_at, ends_at ?? starts_at, timeZone);
}

/** When something from its first day to its last is. */
export function whenOnDays(first: string, last: string): WhenValue {
  return { starts: first, ends: last > first ? last : "", timeZone: "" };
}

/** Whether two things are at the same time, whichever time zones they're written in. */
export function sameWhen(a: WhenValue, b: WhenValue): boolean {
  const [first, second] = [shownIn(a, "UTC"), shownIn(b, "UTC")];
  return first.starts === second.starts && first.ends === second.ends;
}

function clockInUtc(at: number): string {
  return new Date(at).toISOString().slice(0, 16);
}
