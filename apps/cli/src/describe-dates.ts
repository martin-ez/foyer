import type { WhenJson } from "@foyer/shared/gen/foyer/api/v1/document_pb";

/** A day with its weekday, such as "Thu 2026-12-24". */
export function dayWords(day: string): string {
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" });
  return `${weekday.format(Date.parse(day))} ${day}`;
}

/** When something is, such as "Thu 2026-12-24, 19:00–20:30". */
export function whenWords({ starts = "", ends = "" }: WhenJson): string {
  const from = parts(starts);
  const to = parts(ends);
  const start = from.time ? `${dayWords(from.day)}, ${from.time}` : dayWords(from.day);
  if (!to.day) return start;
  if (to.day === from.day) return to.time ? `${start}–${to.time}` : start;
  return `${start} to ${to.time ? `${dayWords(to.day)}, ${to.time}` : dayWords(to.day)}`;
}

/** The hours something is at on a day that's named already, such as "19:00–20:30", or empty when it
 *  has none. */
export function hoursWords({ starts = "", ends = "" }: WhenJson): string {
  const from = parts(starts);
  const to = parts(ends);
  if (!from.time) return "";
  if (!to.time) return from.time;
  return `${from.time}–${to.day === from.day ? to.time : `${dayWords(to.day)}, ${to.time}`}`;
}

/** Whether something starts on a day and has ended by its end. */
export function isWithin({ starts = "", ends = "" }: WhenJson, day: string): boolean {
  return parts(starts).day === day && [day, ""].includes(parts(ends).day);
}

/** A moment, such as "Sat 2026-11-28, 10:12 UTC". */
export function momentWords(moment: string): string {
  const { day, time } = parts(new Date(moment).toISOString());
  return `${dayWords(day)}, ${time.slice(0, 5)} UTC`;
}

function parts(at: string): { day: string; time: string } {
  const [day = "", time = ""] = at.split("T");
  return { day, time };
}
