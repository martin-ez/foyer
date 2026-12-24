import { newId, type WhenValue } from "@foyer/shared/documents";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import {
  type CalendarAnswer,
  type GoogleEvent,
  type ListedCalendar,
  listCalendars,
  listEventsBetween,
  readListedCalendar,
  readsOtherCalendars,
} from "../../google-calendar";
import { first, insert, update } from "../act";
import { nextSeq } from "../spaces";
import type { Access, CallBudget } from "./access";
import { problemIn, Stop } from "./calendar";
import { valuesIn } from "./event";

const minute = 60_000;

const otherReadIntervals = { whileOpen: 5 * minute, whileClosed: 60 * minute };

const busyEvent = "Busy";

/** A calendar in a member's Google account, and the other calendar that shows it, or null. */
export type Listing = ListedCalendar & { otherCalendarId: string | null };

/** Why a member's other calendars can't be listed or shown: they aren't connected or didn't let
 *  Foyer read them, the calendar isn't in their account, or Google can't be reached. */
export type OtherCalendarsProblem = "not-allowed" | "not-found" | "failed";

type OtherCalendar = {
  id: string;
  member_id: string;
  google_calendar_id: string;
  name: string;
  busy_only: number;
  read_at: number | null;
};

type StoredEvent = {
  id: string;
  google_event_id: string;
  title: string;
  starts: string;
  ends: string;
  time_zone: string;
};

type ReadEvent = { title: string; when: WhenValue };

/** The calendars members show from their Google accounts, only to read, and what's in them. */
export class OtherCalendars {
  readonly #storage: DurableObjectStorage;
  readonly #sql: SqlStorage;
  readonly #access: Access;

  constructor(storage: DurableObjectStorage, access: Access) {
    this.#storage = storage;
    this.#sql = storage.sql;
    this.#access = access;
  }

  /** The calendars in a member's account but `foyers`, in Google's order. Takes the new names of
   *  those they show. */
  async list(
    memberId: string,
    foyers: ReadonlySet<string>,
  ): Promise<Listing[] | OtherCalendarsProblem> {
    if (!this.#mayRead(memberId)) return "not-allowed";
    const budget = { left: 8 };
    const listed: ListedCalendar[] = [];
    let pageToken: string | undefined;
    do {
      const token = pageToken;
      const page = await this.#access.call(memberId, budget, (access) =>
        listCalendars(access, token),
      );
      if (!("ok" in page)) return this.#problem(memberId, "Listing a member's calendars", page);
      listed.push(...page.ok.calendars);
      pageToken = page.ok.nextPageToken;
    } while (pageToken);

    const shown = new Map(this.#shownBy(memberId).map((each) => [each.google_calendar_id, each]));
    const theirs = listed.filter(({ id }) => !foyers.has(id));
    this.#storage.transactionSync(() => {
      for (const calendar of theirs) {
        const known = shown.get(calendar.id);
        if (known) this.#rename(known, calendar);
      }
    });
    return theirs.map((calendar) => ({
      ...calendar,
      otherCalendarId: shown.get(calendar.id)?.id ?? null,
    }));
  }

  /** Shows a member one of the calendars in their account but `foyers`, and returns the other
   *  calendar that does. Its events are read at the next run. */
  async show(
    memberId: string,
    googleCalendarId: string,
    foyers: ReadonlySet<string>,
  ): Promise<{ id: string } | OtherCalendarsProblem> {
    if (!this.#mayRead(memberId)) return "not-allowed";
    if (foyers.has(googleCalendarId)) return "not-found";
    const alreadyShown = () =>
      this.#shownBy(memberId).find((each) => each.google_calendar_id === googleCalendarId);
    const already = alreadyShown();
    if (already) return { id: already.id };
    const found = await this.#access.call(memberId, { left: 4 }, (access) =>
      readListedCalendar(access, googleCalendarId),
    );
    if ("gone" in found) return "not-found";
    if (!("ok" in found)) return this.#problem(memberId, "Finding a member's calendar", found);
    if (!this.#mayRead(memberId)) return "not-allowed";
    const meanwhile = alreadyShown();
    if (meanwhile) return { id: meanwhile.id };
    const id = newId();
    this.#storage.transactionSync(() => {
      insert(this.#sql, "other_calendars", {
        id,
        member_id: memberId,
        google_calendar_id: googleCalendarId,
        name: found.ok.name,
        busy_only: found.ok.busyOnly ? 1 : 0,
        seq: nextSeq(this.#sql),
      });
    });
    return { id };
  }

  /** Stops showing one of a member's other calendars, and forgets what's in it. */
  hide(memberId: string, otherCalendarId: string): void {
    if (!this.#shownBy(memberId).some(({ id }) => id === otherCalendarId)) return;
    this.#storage.transactionSync(() => {
      this.#sql.exec("DELETE FROM other_events WHERE calendar_id = ?", otherCalendarId);
      this.#sql.exec("DELETE FROM other_calendars WHERE id = ?", otherCalendarId);
      this.#gone(RowKind.OTHER_CALENDAR, otherCalendarId, memberId);
    });
  }

  /** Shows a member's other calendars in the month too, or no longer. */
  setInMonth(memberId: string, shown: boolean): void {
    this.#storage.transactionSync(() => {
      this.#sql.exec(
        `UPDATE google_connections SET others_in_month = ?1, seq = ?2
         WHERE member_id = ?3 AND others_in_month != ?1`,
        shown ? 1 : 0,
        nextSeq(this.#sql),
        memberId,
      );
    });
  }

  /** Has every other calendar a member shows read at the next run, as after they connect again. */
  readSoon(memberId: string): void {
    this.#sql.exec("UPDATE other_calendars SET read_at = NULL WHERE member_id = ?", memberId);
  }

  /** When one of a member's other calendars is next to be read, or null when they show none. */
  nextReadAt(memberId: string, isHere: boolean): number | null {
    const [longestAgo] = this.#shownBy(memberId);
    if (!longestAgo || !this.#mayRead(memberId)) return null;
    return longestAgo.read_at === null ? 0 : longestAgo.read_at + intervalFor(isHere);
  }

  /** Reads what's in each of a member's other calendars that it's time to read, from the start of
   *  last month to 18 months ahead. One that's gone, or that they can't see any more, is hidden. */
  async readDue(memberId: string, isHere: boolean, budget: CallBudget): Promise<void> {
    if (!this.#mayRead(memberId)) return;
    for (const calendar of this.#shownBy(memberId)) {
      if ((calendar.read_at ?? 0) + intervalFor(isHere) > Date.now()) return;
      const events = await this.#read(calendar, budget);
      if (!this.#shownBy(memberId).some(({ id }) => id === calendar.id)) continue;
      if (events === "gone") this.hide(memberId, calendar.id);
      else this.#keep(calendar, events);
    }
  }

  async #read(
    calendar: OtherCalendar,
    budget: CallBudget,
  ): Promise<Map<string, ReadEvent> | "gone" | null> {
    const window = shownWindow(Date.now());
    const events = new Map<string, ReadEvent>();
    let pageToken: string | undefined;
    do {
      const from = { ...window, ...(pageToken ? { pageToken } : {}) };
      const page = await this.#access.call(calendar.member_id, budget, (access) =>
        listEventsBetween(access, calendar.google_calendar_id, from),
      );
      if ("outOfCalls" in page) throw new Stop("out-of-calls");
      if ("revoked" in page) throw new Stop("access-stopped");
      if ("gone" in page) return "gone";
      if (!("ok" in page)) {
        console.error(`Reading one of a member's calendars failed: ${problemIn(page)}`);
        return null;
      }
      for (const event of page.ok.events) {
        const read = shownOf(event, calendar.busy_only !== 0);
        if (read) events.set(event.id, read);
      }
      pageToken = page.ok.nextPageToken;
    } while (pageToken);
    return events;
  }

  #keep(calendar: OtherCalendar, events: Map<string, ReadEvent> | null): void {
    this.#storage.transactionSync(() => {
      const known = events
        ? this.#sql
            .exec<StoredEvent>(
              `SELECT id, google_event_id, title, starts, ends, time_zone FROM other_events
               WHERE calendar_id = ?`,
              calendar.id,
            )
            .toArray()
        : [];
      const stored = new Map(known.map((event) => [event.google_event_id, event]));
      for (const [googleEventId, { title, when }] of events ?? []) {
        const row = { title, starts: when.starts, ends: when.ends, time_zone: when.timeZone };
        const was = stored.get(googleEventId);
        stored.delete(googleEventId);
        if (
          was &&
          Object.entries(row).every(([key, value]) => was[key as keyof typeof row] === value)
        ) {
          continue;
        }
        const seq = nextSeq(this.#sql);
        if (was) {
          update(this.#sql, "other_events", was.id, { ...row, seq });
        } else {
          const [id, calendar_id] = [newId(), calendar.id];
          const event = { id, calendar_id, google_event_id: googleEventId, ...row, seq };
          insert(this.#sql, "other_events", event);
        }
      }
      for (const { id } of stored.values()) {
        if (!events) break;
        this.#sql.exec("DELETE FROM other_events WHERE id = ?", id);
        this.#gone(RowKind.OTHER_EVENT, id, calendar.member_id);
      }
      this.#sql.exec(
        "UPDATE other_calendars SET read_at = ? WHERE id = ?",
        Date.now(),
        calendar.id,
      );
    });
  }

  #gone(kind: RowKind, id: string, memberId: string): void {
    insert(this.#sql, "gone", { kind, id, seq: nextSeq(this.#sql), member_id: memberId });
  }

  #rename(known: OtherCalendar, { name, busyOnly }: ListedCalendar): void {
    if (known.name === name && (known.busy_only !== 0) === busyOnly) return;
    const values = { name, busy_only: busyOnly ? 1 : 0, seq: nextSeq(this.#sql) };
    update(this.#sql, "other_calendars", known.id, values);
  }

  #problem(
    memberId: string,
    what: string,
    answer: Exclude<CalendarAnswer<unknown>, { ok: unknown }> | { outOfCalls: true },
  ): OtherCalendarsProblem {
    if ("revoked" in answer) {
      this.#access.stopped(memberId);
      return "not-allowed";
    }
    console.error(`${what} failed: ${problemIn(answer)}`);
    return "failed";
  }

  #mayRead(memberId: string): boolean {
    const connection = first<{ scopes: string }>(
      this.#sql,
      "SELECT scopes FROM google_connections WHERE member_id = ? AND state = ?",
      memberId,
      GoogleConnectionState.CONNECTED,
    );
    return connection !== null && readsOtherCalendars(connection.scopes.split(" "));
  }

  #shownBy(memberId: string): OtherCalendar[] {
    return this.#sql
      .exec<OtherCalendar>(
        `SELECT id, member_id, google_calendar_id, name, busy_only, read_at FROM other_calendars
         WHERE member_id = ? ORDER BY read_at IS NOT NULL, read_at, id`,
        memberId,
      )
      .toArray();
  }
}

function intervalFor(isHere: boolean): number {
  return isHere ? otherReadIntervals.whileOpen : otherReadIntervals.whileClosed;
}

function shownWindow(now: number): { timeMin: number; timeMax: number } {
  const today = new Date(now);
  const [year, month, day] = [today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()];
  return { timeMin: Date.UTC(year, month - 1, 1), timeMax: Date.UTC(year, month + 18, day) };
}

function shownOf(event: GoogleEvent, busyOnly: boolean): ReadEvent | null {
  if (event.status === "cancelled") return null;
  if (event.attendees?.some((each) => each.self && each.responseStatus === "declined")) return null;
  const read = valuesIn(event, "UTC");
  if (!read) return null;
  const { title, when } = read;
  const isBusy = busyOnly || (title === "" && event.visibility === "private");
  return { title: isBusy ? busyEvent : title, when };
}
