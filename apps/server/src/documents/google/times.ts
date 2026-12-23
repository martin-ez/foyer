import { shownIn, type WhenValue, whenProblem } from "@foyer/shared/documents";

/** When something from one moment to another is, both in milliseconds since 1970, as a clock in a
 *  time zone shows it. In UTC when that clock can't say it, as in the hour it shows twice. */
export function whenBetween(startsAt: number, endsAt: number, timeZone: string): WhenValue {
  const utc = { starts: clockInUtc(startsAt), ends: clockInUtc(endsAt), timeZone: "UTC" };
  if (whenProblem({ ...utc, timeZone }) !== null) return utc;
  const there = { ...shownIn(utc, timeZone), timeZone };
  return whenProblem(there) === null && sameWhen(there, utc) ? there : utc;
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

/** The moment a day and a time in a time zone is, as RFC 3339 in UTC. */
export function momentIn(starts: string, timeZone: string): string {
  return `${shownIn({ starts, ends: "", timeZone }, "UTC").starts}:00Z`;
}

function clockInUtc(at: number): string {
  return new Date(at).toISOString().slice(0, 16);
}
