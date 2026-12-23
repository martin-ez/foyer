import { dayIn } from "@foyer/shared";
import {
  addDays,
  dayOf,
  isIsoDate,
  movedTo,
  occurrencesBetween,
  repeatFromGoogle,
  type SeriesItem,
  type WhenValue,
  whenProblem,
} from "@foyer/shared/documents";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { sameWhen, whenBetween, whenOnDays } from "../documents/google/times";
import type { GoogleEventTime } from "../google-calendar";
import { type EventFields, eventFieldsOf } from "../google-events";
import type { SeriesInGoogle } from "./google-series";
import type { TodaysItem, TodaysSeries } from "./today";
import { whenOfEvent } from "./when";

/** The dates of one repeating event in today's store, each an event of its own there. */
export type TodaysDates = {
  events: readonly TodaysItem[];
  /** Its record in today's store, or undefined when there's none. */
  record: TodaysSeries | undefined;
  /** What Google has of it, or undefined when Google wasn't asked. */
  inGoogle: SeriesInGoogle | undefined;
  /** The time zone of its space's calendar. */
  timeZone: string;
  /** The Google id of each event. */
  googleIds: ReadonlyMap<string, string>;
  /** Whether an event holds or is in something, or a note links to it, so it stays an item. */
  isUsed: (event: TodaysItem) => boolean;
};

/** A repeating event as one item: what's true of all its dates, the dates moved or skipped, and what
 *  became of each event of today's, which is a date it now covers, a date with its own item, or an
 *  event that's no longer one of its dates. */
export type OneItem = {
  title: string;
  description: string;
  when: WhenValue;
  repeat: string;
  createdAt: number;
  changed: { occurrence: string; when: WhenValue | null; skipped: boolean }[];
  covered: Map<string, string>;
  own: Map<string, string>;
  alone: Set<string>;
};

/** Makes one item of a repeating event's dates, or says why they have to stay separate events. */
export function asOneItem(dates: TodaysDates): OneItem | { apart: string } {
  const { events, record, inGoogle, timeZone, googleIds, isUsed } = dates;
  if (!record) return { apart: "Foyer doesn't know which repeating event it's from." };
  if (record.made_until === null) return { apart: "Foyer was still reading it from Google." };
  if (!inGoogle) return { apart: "Foyer couldn't ask Google how it repeats." };
  if ("unread" in inGoogle) return { apart: inGoogle.unread };
  const fields = eventFieldsOf(inGoogle.event);
  const rule = ruleOf(inGoogle.event.recurrence ?? []);
  if (!fields || rule === null) return { apart: "Foyer can't repeat something this way." };
  const zone = inGoogle.event.start?.timeZone ?? timeZone;
  const when = whenOf(fields, zone);
  const repeat = when && repeatFromGoogle(rule, when);
  if (!when || !repeat || (when.timeZone !== "" && when.timeZone !== zone)) {
    return { apart: "Foyer can't repeat something this way." };
  }

  const item: SeriesItem = { task: false, when, repeat, repeatFrom: RepeatFrom.SCHEDULE };
  const readUntil = new Date(record.made_until).toISOString().slice(0, 10);
  const onRule = new Set(
    occurrencesBetween(
      item,
      {},
      { from: dayOf(when.starts), to: addDays(readUntil, 2), timeZone: when.timeZone || "UTC" },
    ).map(({ occurrence }) => occurrence),
  );
  const listed = new Map<string, { day: string; when: WhenValue | null }>();
  for (const { id, original, start, end } of inGoogle.dates) {
    const day = dayGiven(original, zone);
    if (day === null || !onRule.has(day)) return { apart: "It's on dates its rule doesn't give." };
    const moved = eventFieldsOf({ id, start: start ?? {}, end: end ?? {} });
    listed.set(id, { day, when: moved && whenOf(moved, zone) });
  }

  const found: OneItem = {
    title: fields.title,
    description: fields.description,
    when,
    repeat,
    createdAt: Date.parse(inGoogle.event.created ?? "") || createdFirst(events),
    changed: [],
    covered: new Map(),
    own: new Map(),
    alone: new Set(),
  };
  const held = new Set<string>();
  for (const event of events) {
    const day = listed.get(googleIds.get(event.id) ?? "")?.day;
    if (day === undefined) {
      found.alone.add(event.id);
      continue;
    }
    held.add(day);
    const same = event.title === fields.title && event.description === fields.description;
    if (!same || isUsed(event)) {
      found.own.set(event.id, day);
      found.changed.push({ occurrence: day, when: null, skipped: true });
      continue;
    }
    found.covered.set(event.id, day);
    const now = whenOfEvent(event, timeZone);
    if (now && !sameWhen(now, movedTo(when, day))) {
      found.changed.push({ occurrence: day, when: now, skipped: false });
    }
  }

  const heldFrom = [...held].sort()[0] ?? "";
  const inGoogleOn = new Map([...listed.values()].map((date) => [date.day, date.when]));
  for (const day of onRule) {
    if (held.has(day) || day > addDays(readUntil, -2)) continue;
    const there = inGoogleOn.get(day);
    if (!inGoogleOn.has(day) || (heldFrom !== "" && day >= heldFrom)) {
      found.changed.push({ occurrence: day, when: null, skipped: true });
    } else if (there && !sameWhen(there, movedTo(when, day))) {
      found.changed.push({ occurrence: day, when: there, skipped: false });
    }
  }
  return found;
}

function ruleOf(recurrence: readonly string[]): string | null {
  const lines = recurrence.filter((line) => !line.toUpperCase().startsWith("EXDATE"));
  const [rule] = lines;
  return lines.length === 1 && rule?.toUpperCase().startsWith("RRULE") ? rule : null;
}

function whenOf({ time }: EventFields, timeZone: string): WhenValue | null {
  if (time.allDay) return whenOnDays(time.startsOn, time.endsOn);
  const utc = whenBetween(time.startsAt, time.endsAt, "UTC");
  if (whenProblem({ ...utc, timeZone }) !== null) return null;
  return whenBetween(time.startsAt, time.endsAt, timeZone);
}

function dayGiven(original: GoogleEventTime | null, timeZone: string): string | null {
  if (original?.date !== undefined) return isIsoDate(original.date) ? original.date : null;
  const at = Date.parse(original?.dateTime ?? "");
  return Number.isNaN(at) ? null : dayIn(at, timeZone);
}

function createdFirst(events: readonly TodaysItem[]): number {
  return Math.min(...events.map(({ created_at }) => created_at));
}
