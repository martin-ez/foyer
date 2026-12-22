import { addDays } from "../dates";
import { minutesIntoDay, timeOfDay } from "../time";
import { dayOf, timeOf, type WhenValue } from "./item";

/** When something is, as a clock in a time zone, an IANA name such as "Europe/Madrid", shows it.
 *  Only times fixed in another time zone change. */
export function shownIn(when: WhenValue, timeZone: string): WhenValue {
  if (when.timeZone === "" || when.timeZone === timeZone) return { ...when, timeZone: "" };
  const shown = (moment: string, orAt: string) => {
    const time = timeOf(moment);
    const there = clockAt(momentOf(dayOf(moment), time || orAt, when.timeZone), timeZone);
    return time === "" ? dayOf(there) : there;
  };
  const starts = shown(when.starts, "00:00");
  const ends = when.ends === "" ? "" : shown(when.ends, "23:59");
  return { starts, ends: ends === dayOf(starts) ? "" : ends, timeZone: "" };
}

const minute = 60 * 1000;
const day = 24 * 60 * minute;

function momentOf(date: string, time: string, timeZone: string): number {
  const asUtc = Date.parse(`${date}T${time}Z`);
  const offsetAt = (at: number) =>
    minutesIntoDay(at, date, timeZone) * minute - (at - Date.parse(`${date}T00:00Z`));
  const [before, after] = [offsetAt(asUtc - day), offsetAt(asUtc + day)];
  const early = asUtc - before;
  if (offsetAt(early) === before) return early;
  const late = asUtc - after;
  return offsetAt(late) === after ? late : early;
}

function clockAt(at: number, timeZone: string): string {
  const utcDay = new Date(at).toISOString().slice(0, 10);
  const minutes = minutesIntoDay(at, utcDay, timeZone);
  return `${addDays(utcDay, Math.floor(minutes / 1440))}T${timeOfDay(minutes)}`;
}
