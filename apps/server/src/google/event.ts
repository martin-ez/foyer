import {
  addDays,
  datesBefore,
  datesOf,
  dayOf,
  formatRepeat,
  hasTime,
  isIsoDate,
  lasting,
  lengthOf,
  limitTitle,
  movedTo,
  parseRepeat,
  repeatFromGoogle,
  repeatsFromTick,
  repeatsOn,
  type SeriesRule,
  timeOf,
  type WhenValue,
} from "@foyer/shared";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { GoogleEvent, GoogleEventChanges, GoogleEventFields } from "../google-calendar";
import { plainTextOf } from "../html-text";
import { seriesOf } from "../occurrences";
import { type StoredItem, whenOf } from "../things";
import { sameZone } from "../time-zone";
import { momentIn, sameWhen, whenBetween, whenOnDays } from "./times";

/** What Foyer keeps in step of an event, written as Google has it: whole days, or times at both ends
 *  in a time zone, and the rule as Foyer stores one. */
export type EventValues = {
  title: string;
  description: string;
  when: WhenValue;
  repeat: string;
  /** For a series whose dates Foyer can't count, the one its item shows, and whether no other comes
   *  after it. Its `repeat` is Google's own rule. */
  next?: { eventId: string; when: WhenValue; last: boolean };
  /** Whether it's one date of a series that doesn't happen. */
  cancelled?: true;
};

type NewEvent = GoogleEventFields & Pick<GoogleEventChanges, "recurrence">;

/** The values of an event that change apart from each other. */
export const eventParts = ["title", "description", "time"] as const;

export type EventPart = (typeof eventParts)[number];

const minutesWithoutEnd = 30;

const descriptionLimit = 8192;

const dateAtEnd = /_\d{8}(T\d{6}Z)?$/;

const splitAtEnd = /(_R\d{8}(T\d{6}Z?)?)+$/;

/** Whether two events, or two versions of one, have the same title, description, or time and rule. */
export function samePart(part: EventPart, a: EventValues, b: EventValues): boolean {
  if (part !== "time") return a[part] === b[part];
  if (a.next && b.next && !sameWhen(a.next.when, b.next.when)) return false;
  const zoneMatters = a.repeat !== "" && !sameZone(a.when.timeZone, b.when.timeZone);
  return a.repeat === b.repeat && !zoneMatters && sameWhen(a.when, b.when);
}

/** Whether two events, or two versions of one, have the same values. */
export function sameEvent(a: EventValues, b: EventValues): boolean {
  if (a.cancelled || b.cancelled) return a.cancelled === b.cancelled;
  return eventParts.every((part) => samePart(part, a, b));
}

/** An event's values as Google sent them, in a calendar's time zone when it has none of its own, or
 *  null when Foyer can't read when it is. */
export function valuesIn(event: GoogleEvent, calendarZone: string): EventValues | null {
  const when = whenIn(event, calendarZone);
  if (!when) return null;
  const title = limitTitle((event.summary ?? "").trim().replace(/\s*[\n\r]+\s*/g, " "));
  const description = keptDescription(plainTextOf(event.description ?? ""));
  const [rule = "", ...others] = event.recurrence ?? [];
  const counted = others.length === 0 && /^RRULE:/i.test(rule) && repeatFromGoogle(rule, when);
  const values = { title, description, when, repeat: counted || [rule, ...others].join("\n") };
  return event.status === "cancelled" ? { ...values, cancelled: true } : values;
}

/** What Foyer keeps of an event's description, in plain text: as much as Google takes back, which
 *  cuts off what's longer, counting how Foyer writes it. */
export function keptDescription(description: string): string {
  const kept = description.slice(0, descriptionLimit).trim();
  if (writtenDescription(kept).length <= descriptionLimit) return kept;
  let length = inTag("").length;
  let end = 0;
  for (const sign of kept) {
    length += escaped(sign).length;
    if (length > descriptionLimit) break;
    end += sign.length;
  }
  return kept.slice(0, end).trim();
}

/** When an event from Google is, or null when Foyer can't read it. */
export function whenIn({ start, end }: GoogleEvent, calendarZone: string): WhenValue | null {
  if (start?.date) {
    if (!isIsoDate(start.date)) return null;
    const last = end?.date && isIsoDate(end.date) ? addDays(end.date, -1) : start.date;
    return whenOnDays(start.date, last);
  }
  const startsAt = Date.parse(start?.dateTime ?? "");
  if (Number.isNaN(startsAt)) return null;
  const endsAt = Date.parse(end?.dateTime ?? "");
  const until = Number.isNaN(endsAt) ? startsAt : Math.max(startsAt, endsAt);
  return whenBetween(startsAt, until, start?.timeZone || calendarZone);
}

/** Whether Foyer can't count the dates of a series Google has. */
export function isUncounted({ repeat }: EventValues): boolean {
  return repeat !== "" && parseRepeat(repeat) === null;
}

/** Whether an item is a series of its own in Google, rather than a single event. */
export function isSeries(item: StoredItem): boolean {
  return item.repeat !== "" && !repeatsFromTick(seriesOf(item));
}

/** What an item with a date is in Google, for a person whose times without a time zone are in
 *  `timeZone`. A task that moved on since Google last had it goes on being the series it was. */
export function eventFor(
  item: StoredItem,
  timeZone: string,
  known: EventValues | null = null,
): EventValues {
  const { title, google_description: description, repeat } = item;
  const when = whenInGoogle(whenOf(item) ?? whenOnDays("1970-01-01", ""), timeZone);
  if (known?.next && repeat === "") {
    return { ...known, title, description, next: { ...known.next, when } };
  }
  if (!isSeries(item)) return { title, description, when, repeat: "" };
  return { title, description, ...(movedOn(item, when, known) ?? { when, repeat }) };
}

/** When something is in Google, where a time needs an end and a time zone. A first day without a time
 *  starts at midnight, and a last day without one runs to its end. */
export function whenInGoogle(when: WhenValue, timeZone: string): WhenValue {
  if (!hasTime(when)) return when;
  const starts = timeOf(when.starts) === "" ? `${when.starts}T00:00` : when.starts;
  const timed = { starts, ends: when.ends, timeZone: when.timeZone || timeZone };
  if (when.ends === "") return lasting(timed, minutesWithoutEnd);
  return timeOf(when.ends) === "" ? { ...timed, ends: `${addDays(when.ends, 1)}T00:00` } : timed;
}

/** Whether an event is one date of a series, by its id. */
export function isDateId(eventId: string): boolean {
  return dateAtEnd.test(eventId);
}

/** The series one date is of, by its event's id. */
export function seriesIdOf(eventId: string): string {
  return eventId.replace(dateAtEnd, "");
}

/** The series that Google first split a series from, by its event's id, or the series itself when it
 *  wasn't split from any. Those split from one sort by id in the order of their first dates. */
export function firstSeriesIdOf(eventId: string): string {
  return eventId.replace(splitAtEnd, "");
}

/** What an item's date and rule become once its event has these in Google, where it last had
 *  `known`. Times set in Foyer without a time zone or an end stay without them, and a task that moved
 *  on stays as many dates into its series. */
export function timesFrom(
  google: EventValues,
  item: StoredItem,
  known: EventValues | null,
  timeZone: string,
): { when: WhenValue; repeat: string } {
  const stored = whenOf(item);
  if (google.next) return { when: asWritten(google.next.when, stored, timeZone), repeat: "" };
  const when = asWritten(google.when, stored, timeZone);
  const { repeat } = google;
  const [rule, before] = [parseRepeat(repeat), known && parseRepeat(known.repeat)];
  if (!item.task || !stored || !rule || !before || !known) return { when, repeat };

  const current = dayOf(whenInGoogle(stored, timeZone).starts);
  const passed = datesBefore(before, dayOf(known.when.starts), current);
  if (passed === 0) return { when, repeat };
  const inStep = rule.frequency === before.frequency && rule.interval === before.interval;
  let day = dayOf(google.when.starts);
  let gone = -1;
  for (const date of datesOf(rule, day)) {
    day = date;
    gone += 1;
    if (inStep ? gone === passed : date >= current) break;
  }
  const { count } = rule;
  const left = count === undefined ? rule : { ...rule, count: count - gone };
  return { when: movedTo(when, day), repeat: formatRepeat(left) };
}

/** An event's values as Google's Calendar API takes them, to make it. */
export function fieldsToMake(values: EventValues): NewEvent {
  const { title: summary, when, repeat } = values;
  const recurrence = repeat === "" ? {} : { recurrence: ruleLines(values) };
  return {
    summary,
    description: writtenDescription(values.description),
    ...timesOf(when),
    ...recurrence,
  };
}

/** The fields that make an event Google has what it should be, or null when it's that already. Which
 *  date a series whose dates Foyer can't count shows isn't among them. */
export function fieldsToChange(known: EventValues, wanted: EventValues): GoogleEventChanges | null {
  const { next: _, ...values } = wanted;
  const brought = known.cancelled === true;
  const differs = (part: EventPart) => brought || !samePart(part, known, values);
  if (!eventParts.some(differs)) return null;
  return {
    ...(brought ? { status: "confirmed" } : {}),
    ...(differs("title") ? { summary: values.title } : {}),
    ...(differs("description") ? { description: writtenDescription(values.description) } : {}),
    ...(differs("time") ? { ...timesOf(values.when), ...recurrenceOf(known, values) } : {}),
  };
}

/** Whether a series has a date on a day by its rule, even one that was moved or cancelled. */
export function isOn({ when, repeat }: EventValues, day: string): boolean {
  return repeatsOn({ task: false, when, repeat, repeatFrom: RepeatFrom.SCHEDULE }, day);
}

/** One date of a series, as its rule has it, named by its day. */
export function dateOf(series: EventValues, day: string): EventValues {
  const { title, description, when } = series;
  return { title, description, when: movedTo(when, day), repeat: "" };
}

/** What names one date of a series in Google: its day, or the moment its rule has it at. */
export function originalStart(series: EventValues, day: string): string {
  if (!hasTime(series.when)) return day;
  return momentIn(movedTo(series.when, day).starts, series.when.timeZone);
}

/** One date of a series as Google sent it, which leaves out what a cancelled one was. */
export function dateIn(event: GoogleEvent, series: EventValues, day: string): EventValues | null {
  if (event.status === "cancelled") return { ...dateOf(series, day), cancelled: true };
  return valuesIn(event, series.when.timeZone || "UTC");
}

/** The day that names an occurrence Google sent, in its series' time zone, or null when it doesn't
 *  say. */
export function dayOfInstance({ originalStartTime }: GoogleEvent, series: EventValues) {
  const start = originalStartTime && { ...originalStartTime, timeZone: series.when.timeZone };
  const when = start && whenIn({ id: "", start, end: start }, "UTC");
  return when ? dayOf(when.starts) : null;
}

/** A series as it is once only its dates that have started by `now` are left, or null when none
 *  has. */
export function endedBy(series: EventValues, now: number): EventValues | null {
  const rule = parseRepeat(series.repeat);
  if (!rule) return null;
  let last: string | null = null;
  for (const day of datesOf(rule, dayOf(series.when.starts))) {
    if (startOf(movedTo(series.when, day), "UTC") > now) break;
    last = day;
  }
  if (last === null) return null;
  return { ...series, repeat: formatRepeat({ ...withoutEnd(rule), until: last }) };
}

/** The moment something starts, in milliseconds since 1970: a day alone, at its midnight. */
export function startOf(when: WhenValue, timeZone: string): number {
  const starts = timeOf(when.starts) === "" ? `${when.starts}T00:00` : when.starts;
  return Date.parse(momentIn(starts, when.timeZone || timeZone));
}

/** The moment something is over, in milliseconds since 1970: a day alone, at its end. */
export function endOf(when: WhenValue, timeZone: string): number {
  const { ends } = when;
  if (ends === "" && timeOf(when.starts) !== "") return startOf(when, timeZone);
  const last = ends || when.starts;
  const until = timeOf(last) === "" ? `${addDays(last, 1)}T00:00` : last;
  return Date.parse(momentIn(until, when.timeZone || timeZone));
}

function movedOn(
  item: StoredItem,
  when: WhenValue,
  known: EventValues | null,
): Pick<EventValues, "when" | "repeat"> | null {
  const [rule, before] = [parseRepeat(item.repeat), known && parseRepeat(known.repeat)];
  if (!known || !rule || !before || item.task === 0) return null;
  const [first, day] = [dayOf(known.when.starts), dayOf(when.starts)];
  const sameDates = formatRepeat(withoutEnd(rule)) === formatRepeat(withoutEnd(before));
  if (day <= first || !sameDates) return null;
  const endless = withoutEnd(before);
  if (datesOf(endless, first, day).next().value !== day) return null;
  const { count } = rule;
  const passed = datesBefore(endless, first, day);
  const whole = count === undefined ? rule : { ...rule, count: count + passed };
  return { when: movedTo(when, first), repeat: formatRepeat(whole) };
}

function asWritten(google: WhenValue, stored: WhenValue | null, timeZone: string): WhenValue {
  if (!hasTime(google) || !stored || !hasTime(stored)) return google;
  const floats = stored.timeZone === "" && sameZone(google.timeZone, timeZone);
  const endless = stored.ends === "" && lengthOf(google) === minutesWithoutEnd;
  return {
    starts: google.starts,
    ends: endless ? "" : google.ends,
    timeZone: floats ? "" : google.timeZone,
  };
}

function timesOf({ starts, ends, timeZone }: WhenValue): Pick<GoogleEventFields, "start" | "end"> {
  if (timeOf(starts) === "") {
    const day = (date: string) => ({ date, dateTime: null, timeZone: null });
    return { start: day(starts), end: day(addDays(ends || starts, 1)) };
  }
  const moment = (each: string) => ({ date: null, dateTime: `${each}:00`, timeZone });
  return { start: moment(starts), end: moment(ends) };
}

function writtenDescription(description: string): string {
  return plainTextOf(description) === description ? description : inTag(escaped(description));
}

function inTag(html: string): string {
  return `<span>${html}</span>`;
}

function escaped(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\n", "<br>");
}

function recurrenceOf(known: EventValues, values: EventValues): Pick<NewEvent, "recurrence"> {
  if (values.repeat !== "") return { recurrence: ruleLines(values) };
  return known.repeat === "" ? {} : { recurrence: null };
}

function ruleLines({ repeat, when }: EventValues): string[] {
  const rule = parseRepeat(repeat);
  if (!rule) return repeat.split("\n");
  if (rule.until === undefined || !hasTime(when)) return [`RRULE:${repeat}`];
  const end = momentIn(`${rule.until}T23:59`, when.timeZone).replace(":00Z", ":59Z");
  const until = `UNTIL=${rule.until.replaceAll("-", "")}`;
  return [`RRULE:${repeat.replace(until, `UNTIL=${end.replace(/[-:]/g, "")}`)}`];
}

function withoutEnd(rule: SeriesRule): SeriesRule {
  const { count: _, until: __, ...endless } = rule;
  return endless as SeriesRule;
}
