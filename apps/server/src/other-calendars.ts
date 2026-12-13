import { newId } from "@foyer/shared";
import type { OutOfCalls, SyncOutcome } from "./event-sync";
import {
  type CalendarAnswer,
  type GoogleEvent,
  type ListedCalendar,
  listCalendars,
  listEventsBetween,
  readListedCalendar,
  readsOtherCalendars,
} from "./google-calendar";
import { eventFieldsOf, occurrenceWindow, untitledEvent } from "./google-events";
import { bury, nextSeq, nextSeqs, type RowKey } from "./rows";

const minute = 60_000;

/** How often the household reads a member's other calendars while a device is connected. */
export const otherReadIntervalWhileConnected = 5 * minute;

/** How often the household reads a member's other calendars while no device is connected. */
export const otherReadIntervalWhileAway = 60 * minute;

/** The title of an event in a calendar the member only sees when they're busy in, or of a private
 *  event without one. */
export const busyEvent = "Busy";

/** The most rows one update to devices holds, so a calendar read for the first time reaches them in
 *  several. */
const rowsPerUpdate = 500;

/** Calls Google with a member's access, as `WithAccess` does, within a budget of calls of its own
 *  when one is given, rather than the run's. */
export type WithAccessWithin = <T>(
  memberId: string,
  call: (accessToken: string) => Promise<CalendarAnswer<T>>,
  budget?: CallBudget,
) => Promise<CalendarAnswer<T> | OutOfCalls>;

/** How many calls to Google are left to make. */
export type CallBudget = { left: number };

/** A calendar in a member's Google account, and the other calendar showing it, if any. */
export type GoogleCalendarListing = ListedCalendar & { otherCalendarId: string | null };

/** Why the household can't list or show a member's other calendars: they aren't connected, or
 *  didn't let Foyer read them; the calendar isn't theirs; or Google failed. */
export type OtherCalendarsRefusal = "not-allowed" | "not-found" | "failed";

/** One of a member's other calendars, as the household reads it. */
export type OtherCalendar = {
  id: string;
  member_id: string;
  google_calendar_id: string;
  busy_only: number;
  read_at: number | null;
};

type StoredEvent = {
  id: string;
  google_event_id: string;
  title: string;
  starts_on: string | null;
  ends_on: string | null;
  starts_at: number | null;
  ends_at: number | null;
};

type ReadEvent = Omit<StoredEvent, "id">;

/** Keeps the calendars members show from their Google accounts, read only, and their events, which
 *  only that member receives. */
export class OtherCalendars {
  readonly #storage: DurableObjectStorage;
  readonly #withAccess: WithAccessWithin;
  readonly #changed: (keys: RowKey[]) => void;

  constructor(
    storage: DurableObjectStorage,
    withAccess: WithAccessWithin,
    changed: (keys: RowKey[]) => void,
  ) {
    this.#storage = storage;
    this.#withAccess = withAccess;
    this.#changed = changed;
  }

  /** The calendars in a member's Google account other than those Foyer made for spaces, in the
   *  order Google lists them. Brings the names of those they show up to date. */
  async list(memberId: string): Promise<GoogleCalendarListing[] | OtherCalendarsRefusal> {
    if (!this.#mayRead(memberId)) return "not-allowed";
    const budget = { left: 8 };
    const listed: ListedCalendar[] = [];
    let pageToken: string | undefined;
    do {
      const token = pageToken;
      const page = await this.#withAccess(
        memberId,
        (access) => listCalendars(access, token),
        budget,
      );
      if (!("ok" in page)) return refusalOf("Listing a member's Google calendars", page);
      listed.push(...page.ok.calendars);
      pageToken = page.ok.nextPageToken;
    } while (pageToken);

    const foyers = this.#foyerCalendars();
    const shown = new Map(this.#shownBy(memberId).map((each) => [each.google_calendar_id, each]));
    const theirs = listed.filter(({ id }) => !foyers.has(id));
    this.#rename(
      theirs.flatMap((calendar) => {
        const other = shown.get(calendar.id);
        return other &&
          (other.name !== calendar.name || Boolean(other.busy_only) !== calendar.busyOnly)
          ? [{ id: other.id, name: calendar.name, busyOnly: calendar.busyOnly }]
          : [];
      }),
    );
    return theirs.map((calendar) => ({
      ...calendar,
      otherCalendarId: shown.get(calendar.id)?.id ?? null,
    }));
  }

  /** Shows one of the calendars in a member's Google account to them, and returns the other
   *  calendar that shows it, which is read at the next run. */
  async show(memberId: string, googleCalendarId: string): Promise<string | OtherCalendarsRefusal> {
    if (!this.#mayRead(memberId)) return "not-allowed";
    const already = this.#shownBy(memberId).find(
      (calendar) => calendar.google_calendar_id === googleCalendarId,
    );
    if (already) return already.id;
    if (this.#foyerCalendars().has(googleCalendarId)) return "not-found";
    const found = await this.#withAccess(
      memberId,
      (access) => readListedCalendar(access, googleCalendarId),
      { left: 4 },
    );
    if ("gone" in found) return "not-found";
    if (!("ok" in found)) return refusalOf("Finding a member's Google calendar", found);

    const { sql } = this.#storage;
    const id = newId();
    this.#storage.transactionSync(() => {
      sql.exec(
        `INSERT INTO other_calendars (id, member_id, google_calendar_id, name, busy_only, read_at,
           seq)
         VALUES (?, ?, ?, ?, ?, NULL, ?)`,
        id,
        memberId,
        googleCalendarId,
        found.ok.name,
        found.ok.busyOnly ? 1 : 0,
        nextSeq(sql),
      );
    });
    this.#changed([{ kind: "other_calendar", id }]);
    return id;
  }

  /** Stops showing one of a member's other calendars, and forgets it and its events. Does nothing
   *  for a calendar that isn't theirs. */
  hide(memberId: string, otherCalendarId: string): void {
    const changed = this.#storage.transactionSync(() =>
      this.#forget(
        this.#shownBy(memberId).filter((calendar) => calendar.id === otherCalendarId),
        memberId,
      ),
    );
    this.#changed(changed);
  }

  /** Forgets every other calendar a member shows, and their events, inside the caller's
   *  transaction, and returns the rows that changed. */
  forgetAllOf(memberId: string): RowKey[] {
    return this.#forget(this.#shownBy(memberId), memberId);
  }

  /** Has every other calendar a member shows read at the next run, as after they connect again. */
  readAllOfSoon(memberId: string): void {
    this.#storage.sql.exec(
      "UPDATE other_calendars SET read_at = NULL WHERE member_id = ?",
      memberId,
    );
  }

  /** The other calendars due a read, longest unread first: those of connected members, never read
   *  or last read longer ago than `interval`. */
  due(interval: number): OtherCalendar[] {
    return this.#readable().filter(({ read_at }) => (read_at ?? 0) + interval <= Date.now());
  }

  /** When the next other calendar is due a read, or null when none is. */
  nextReadAt(interval: number): number | null {
    const [first] = this.#readable();
    if (!first) return null;
    return first.read_at === null ? 0 : first.read_at + interval;
  }

  /** Reads an other calendar's events from the start of last month to 18 months ahead, and keeps
   *  them in step: adds new ones, changes those that changed, and deletes those gone. A calendar
   *  Google no longer has, or no longer lets the member read, is forgotten. */
  async read(calendar: OtherCalendar): Promise<SyncOutcome> {
    const window = occurrenceWindow(Date.now());
    const read: GoogleEvent[] = [];
    let pageToken: string | undefined;
    do {
      const token = pageToken;
      const page = await this.#withAccess(calendar.member_id, (access) =>
        listEventsBetween(access, calendar.google_calendar_id, {
          timeMin: window.from,
          timeMax: window.to,
          ...(token ? { pageToken: token } : {}),
        }),
      );
      if ("outOfCalls" in page) return "postponed";
      if ("revoked" in page) return { accessStopped: calendar.member_id };
      if ("gone" in page) {
        this.hide(calendar.member_id, calendar.id);
        return "done";
      }
      if (!("ok" in page)) {
        const reason = "failed" in page ? page.failed : JSON.stringify(page);
        console.error(`Reading other calendar ${calendar.id} failed: ${reason}`);
        return "failed";
      }
      read.push(...page.ok.events);
      pageToken = page.ok.nextPageToken;
    } while (pageToken);
    this.#keep(
      calendar,
      read.flatMap((event) => readEventOf(event, calendar.busy_only !== 0)),
    );
    return "done";
  }

  #keep(calendar: OtherCalendar, read: ReadEvent[]): void {
    const { sql } = this.#storage;
    const changed = this.#storage.transactionSync(() => {
      const stored = new Map(
        sql
          .exec<StoredEvent>(
            `SELECT id, google_event_id, title, starts_on, ends_on, starts_at, ends_at
             FROM other_events WHERE calendar_id = ?`,
            calendar.id,
          )
          .toArray()
          .map((event) => [event.google_event_id, event]),
      );
      const fresh = new Map(read.map((event) => [event.google_event_id, event]));
      const added = [...fresh.values()].filter((event) => !stored.has(event.google_event_id));
      const changedEvents = [...fresh.values()].flatMap((event) => {
        const was = stored.get(event.google_event_id);
        return was && !sameEvent(was, event) ? [{ ...event, id: was.id }] : [];
      });
      const gone = [...stored.values()].filter((event) => !fresh.has(event.google_event_id));
      const seqs = nextSeqs(sql, added.length + changedEvents.length + gone.length);
      let next = 0;
      const keys: RowKey[] = [];
      for (const event of added) {
        const id = newId();
        sql.exec(
          `INSERT INTO other_events (id, calendar_id, google_event_id, title, starts_on, ends_on,
             starts_at, ends_at, seq)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id,
          calendar.id,
          event.google_event_id,
          event.title,
          event.starts_on,
          event.ends_on,
          event.starts_at,
          event.ends_at,
          seqs[next++],
        );
        keys.push({ kind: "other_event", id });
      }
      for (const event of changedEvents) {
        sql.exec(
          `UPDATE other_events SET title = ?, starts_on = ?, ends_on = ?, starts_at = ?, ends_at = ?,
             seq = ?
           WHERE id = ?`,
          event.title,
          event.starts_on,
          event.ends_on,
          event.starts_at,
          event.ends_at,
          seqs[next++],
          event.id,
        );
        keys.push({ kind: "other_event", id: event.id });
      }
      for (const event of gone) {
        const seq = seqs[next++] ?? 0;
        sql.exec("DELETE FROM other_events WHERE id = ?", event.id);
        bury(sql, [{ kind: "other_event", id: event.id, visibleTo: calendar.member_id, seq }]);
        keys.push({ kind: "other_event", id: event.id });
      }
      sql.exec("UPDATE other_calendars SET read_at = ? WHERE id = ?", Date.now(), calendar.id);
      return keys;
    });
    for (let start = 0; start < changed.length; start += rowsPerUpdate) {
      this.#changed(changed.slice(start, start + rowsPerUpdate));
    }
  }

  #forget(calendars: readonly { id: string }[], memberId: string): RowKey[] {
    if (calendars.length === 0) return [];
    const { sql } = this.#storage;
    const ids = JSON.stringify(calendars.map(({ id }) => id));
    const events = sql
      .exec<{ id: string }>(
        "SELECT id FROM other_events WHERE calendar_id IN (SELECT value FROM json_each(?))",
        ids,
      )
      .toArray();
    const seq = nextSeq(sql);
    sql.exec("DELETE FROM other_events WHERE calendar_id IN (SELECT value FROM json_each(?))", ids);
    sql.exec("DELETE FROM other_calendars WHERE id IN (SELECT value FROM json_each(?))", ids);
    const keys: RowKey[] = [
      ...events.map(({ id }): RowKey => ({ kind: "other_event", id })),
      ...calendars.map(({ id }): RowKey => ({ kind: "other_calendar", id })),
    ];
    bury(
      sql,
      keys.map((key) => ({ ...key, visibleTo: memberId, seq })),
    );
    return keys;
  }

  #rename(calendars: { id: string; name: string; busyOnly: boolean }[]): void {
    if (calendars.length === 0) return;
    const { sql } = this.#storage;
    this.#storage.transactionSync(() => {
      for (const calendar of calendars) {
        sql.exec(
          "UPDATE other_calendars SET name = ?, busy_only = ?, seq = ? WHERE id = ?",
          calendar.name,
          calendar.busyOnly ? 1 : 0,
          nextSeq(sql),
          calendar.id,
        );
      }
    });
    this.#changed(calendars.map(({ id }) => ({ kind: "other_calendar", id })));
  }

  #mayRead(memberId: string): boolean {
    const [connection] = this.#storage.sql
      .exec<{ scope: string }>(
        "SELECT scope FROM google_connections WHERE member_id = ? AND state = 'connected'",
        memberId,
      )
      .toArray();
    return connection !== undefined && readsOtherCalendars(connection.scope.split(" "));
  }

  #foyerCalendars(): Set<string> {
    return new Set(
      this.#storage.sql
        .exec<{ google_calendar_id: string }>("SELECT google_calendar_id FROM space_calendars")
        .toArray()
        .map(({ google_calendar_id }) => google_calendar_id),
    );
  }

  #shownBy(memberId: string): (OtherCalendar & { name: string })[] {
    return this.#storage.sql
      .exec<OtherCalendar & { name: string }>(
        `SELECT id, member_id, google_calendar_id, name, busy_only, read_at FROM other_calendars
         WHERE member_id = ?`,
        memberId,
      )
      .toArray();
  }

  #readable(): OtherCalendar[] {
    return this.#storage.sql
      .exec<OtherCalendar>(
        `SELECT other_calendars.id, other_calendars.member_id, other_calendars.google_calendar_id,
           other_calendars.busy_only, other_calendars.read_at
         FROM other_calendars JOIN google_connections
           ON google_connections.member_id = other_calendars.member_id
           AND google_connections.state = 'connected'
         ORDER BY other_calendars.read_at IS NOT NULL, other_calendars.read_at, other_calendars.id`,
      )
      .toArray();
  }
}

/** What the household keeps of an event in an other calendar, or nothing for one it can't read, or
 *  that the member declined. */
function readEventOf(event: GoogleEvent, busyOnly: boolean): ReadEvent[] {
  if (event.status === "cancelled") return [];
  if (event.attendees?.some((each) => each.self && each.responseStatus === "declined")) return [];
  const fields = eventFieldsOf(event);
  if (!fields) return [];
  const titled = !busyOnly && Boolean(event.summary?.trim());
  const title = titled
    ? fields.title
    : busyOnly || event.visibility === "private"
      ? busyEvent
      : untitledEvent;
  const { time } = fields;
  return [
    {
      google_event_id: event.id,
      title,
      starts_on: time.allDay ? time.startsOn : null,
      ends_on: time.allDay ? time.endsOn : null,
      starts_at: time.allDay ? null : time.startsAt,
      ends_at: time.allDay ? null : time.endsAt,
    },
  ];
}

function sameEvent(a: ReadEvent, b: ReadEvent): boolean {
  return (
    a.title === b.title &&
    a.starts_on === b.starts_on &&
    a.ends_on === b.ends_on &&
    a.starts_at === b.starts_at &&
    a.ends_at === b.ends_at
  );
}

function refusalOf(what: string, answer: object): OtherCalendarsRefusal {
  if ("revoked" in answer) return "not-allowed";
  const reason = "failed" in answer ? answer.failed : JSON.stringify(answer);
  console.error(`${what} failed: ${reason}`);
  return "failed";
}
