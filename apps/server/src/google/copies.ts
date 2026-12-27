import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import { finds, first, insert } from "../act";
import { delayAfter } from "./access";
import { type EventValues, endOf, firstSeriesIdOf, isDateId, seriesIdOf } from "./event";

/** What a member's Foyer calendar has of an item, or of one date of a series that was changed there:
 *  the event's id, the version of it that Foyer knows, and its values then. */
export type Copy = {
  itemId: string;
  /** The day that names the date, or empty for the item itself. */
  occurrence: string;
  eventId: string;
  /** Null until Google said that it has the event, and empty when its series changed since, which
   *  can give the date another event. */
  etag: string | null;
  event: EventValues | null;
};

/** An item to write to a member's calendar. */
export type Write = { member_id: string; item_id: string; version: number; tries: number };

/** What each member's calendar has in Google, and what's still to be written there. */
export class Copies {
  readonly #sql: SqlStorage;

  constructor(sql: SqlStorage) {
    this.#sql = sql;
  }

  /** What a member's calendar has of an item, or of one date of it. */
  of(memberId: string, itemId: string, occurrence = ""): Copy | null {
    return this.#one("item_id = ? AND occurrence = ?", memberId, itemId, occurrence);
  }

  /** What an event in a member's calendar is a copy of. */
  at(memberId: string, eventId: string): Copy | null {
    return this.#one("event_id = ?", memberId, eventId);
  }

  /** The dates of a series that were changed in a member's calendar. */
  datesOf(memberId: string, itemId: string): Copy[] {
    return this.#all("item_id = ? AND occurrence != ''", memberId, itemId);
  }

  /** The items a member's calendar has as dates of a series there. */
  ownDatesOf(memberId: string, seriesEventId: string): Copy[] {
    return this.#all(
      "event_id > ? AND event_id < ? AND occurrence = ''",
      memberId,
      `${seriesEventId}_`,
      `${seriesEventId}\``,
    ).filter(({ eventId }) => isDateId(eventId) && seriesIdOf(eventId) === seriesEventId);
  }

  /** What a member's calendar has of the series that another goes on from, by the other's event's id:
   *  the last before it of those split from the same one. */
  before(memberId: string, eventId: string): Copy | null {
    const firstId = firstSeriesIdOf(eventId);
    const earlier = this.#all(
      "event_id >= ? AND event_id < ? AND occurrence = '' ORDER BY event_id",
      memberId,
      firstId,
      eventId,
    );
    return earlier.findLast((copy) => firstSeriesIdOf(copy.eventId) === firstId) ?? null;
  }

  /** Everything a member's calendar has. */
  allOf(memberId: string): Copy[] {
    return this.#all("true", memberId);
  }

  /** Notes what a member's calendar has, in place of anything known of that item, date or event. */
  keep(memberId: string, copy: Copy): void {
    const next = copy.event?.next;
    this.#sql.exec(
      `INSERT OR REPLACE INTO google_copies
         (member_id, item_id, occurrence, event_id, etag, event, over_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      memberId,
      copy.itemId,
      copy.occurrence,
      copy.eventId,
      copy.etag,
      copy.event && JSON.stringify(copy.event),
      next && !next.last ? endOf(next.when, "UTC") : null,
    );
  }

  /** The series whose dates Foyer can't count, and whose item shows one that's over. */
  overBy(memberId: string, now: number): Copy[] {
    return this.#all("over_at <= ?", memberId, now);
  }

  /** When the first date shown of a series that Foyer can't count is over, or null for none. */
  nextOverAt(memberId: string): number | null {
    return this.#sql
      .exec<{ at: number | null }>(
        "SELECT min(over_at) AS at FROM google_copies WHERE member_id = ? AND over_at IS NOT NULL",
        memberId,
      )
      .one().at;
  }

  /** Forgets what a member's calendar has of an item, and of its dates. */
  forget(memberId: string, itemId: string): void {
    this.#sql.exec(
      "DELETE FROM google_copies WHERE member_id = ? AND item_id = ?",
      memberId,
      itemId,
    );
  }

  /** Has an item go on with another event in a member's calendar, still to be read. Its last one is
   *  left there for good, with its dates. */
  goOnWith(memberId: string, eventId: string, copy: Copy): void {
    insert(this.#sql, "google_left_events", { member_id: memberId, event_id: copy.eventId });
    this.forget(memberId, copy.itemId);
    this.keep(memberId, { ...copy, eventId, etag: "" });
  }

  /** Whether an event in a member's calendar is one that an item left there. */
  hasLeft(memberId: string, eventId: string): boolean {
    return finds(
      this.#sql,
      "SELECT 1 FROM google_left_events WHERE member_id = ? AND event_id = ?",
      memberId,
      eventId,
    );
  }

  /** Forgets one date of a series in a member's calendar. */
  forgetDate(memberId: string, { itemId, occurrence }: Copy): void {
    this.#sql.exec(
      "DELETE FROM google_copies WHERE member_id = ? AND item_id = ? AND occurrence = ?",
      memberId,
      itemId,
      occurrence,
    );
  }

  /** Has one date of a series looked up again in a member's calendar, which no longer has the event
   *  it was. */
  findAgain(memberId: string, copy: Copy): void {
    this.keep(memberId, { ...copy, etag: "" });
    this.queue(memberId, copy.itemId);
  }

  /** Has every date of a series that was changed in a member's calendar looked up there again, as
   *  after the series changed, which can change them or give them other events: but for those
   *  cancelled, unless `cancelled`. */
  findDatesAgain(
    memberId: string,
    { itemId, eventId }: Copy,
    { cancelled = true }: { cancelled?: boolean } = {},
  ): void {
    for (const date of this.datesOf(memberId, itemId)) {
      if (cancelled || !date.event?.cancelled) this.keep(memberId, { ...date, etag: "" });
    }
    this.queue(memberId, itemId);
    for (const own of this.ownDatesOf(memberId, eventId)) this.findAgain(memberId, own);
  }

  /** Has an item written to a member's calendar. */
  queue(memberId: string, itemId: string): void {
    this.#sql.exec(
      `INSERT INTO google_writes (member_id, item_id, version, tries, next_attempt_at)
       VALUES (?, ?, 1, 0, 0) ${again}`,
      memberId,
      itemId,
    );
  }

  /** Has an item written to a member's calendar, unless it already waits to be, or to be tried
   *  again. */
  queueUnlessWaiting(memberId: string, itemId: string): void {
    if (this.nextTryOf(memberId, itemId) === null) this.queue(memberId, itemId);
  }

  /** Has everything that changed after a number written to the calendars it's in, or belongs in. */
  queueChanged(after: number): void {
    if (!finds(this.#sql, "SELECT 1 FROM google_connections WHERE calendar_id IS NOT NULL")) return;
    this.#sql.exec(
      `WITH changed (id) AS (
         SELECT id FROM items WHERE seq > ?1
         UNION SELECT item_id FROM occurrences WHERE seq > ?1
         UNION SELECT id FROM gone WHERE seq > ?1 AND kind = ${RowKind.ITEM}
         UNION SELECT items.id FROM items JOIN items AS space ON space.id = items.space_id
           WHERE space.seq > ?1 AND space.parent_id IS NULL
       )
       INSERT INTO google_writes (member_id, item_id, version, tries, next_attempt_at)
       SELECT member_id, changed.id, 1, 0, 0 FROM changed
         JOIN google_connections ON calendar_id IS NOT NULL
         LEFT JOIN items ON items.id = changed.id
         LEFT JOIN spaces ON spaces.item_id = items.space_id
       WHERE ${inCalendar} OR (${timed} AND ${seen}) ${again}`,
      after,
    );
  }

  /** Has everything that belongs in a member's calendar written there, what's to come first. */
  queueAll(memberId: string, today: string): void {
    this.#sql.exec(
      `INSERT INTO google_writes (member_id, item_id, version, tries, next_attempt_at)
       SELECT google_connections.member_id, items.id, 1, 0, 0 FROM items
         JOIN spaces ON spaces.item_id = items.space_id
         JOIN google_connections ON google_connections.member_id = ?
       WHERE items.deleted_at IS NULL AND ${timed} AND ${seen}
       ORDER BY items.starts < ? AND items.repeat = '', items.starts ${again}`,
      memberId,
      today,
    );
  }

  /** Some of the items whose time to be written has come, those waiting longest first. */
  due(memberId: string, now: number): Write[] {
    return this.#sql
      .exec<Write>(
        `SELECT member_id, item_id, version, tries FROM google_writes
         WHERE member_id = ? AND next_attempt_at <= ? ORDER BY next_attempt_at, rowid LIMIT 40`,
        memberId,
        now,
      )
      .toArray();
  }

  /** When one item is to be written to a member's calendar, or null when it isn't. */
  nextTryOf(memberId: string, itemId: string): number | null {
    const write = first<{ at: number }>(
      this.#sql,
      "SELECT next_attempt_at AS at FROM google_writes WHERE member_id = ? AND item_id = ?",
      memberId,
      itemId,
    );
    return write?.at ?? null;
  }

  /** When an item is next to be written to a member's calendar, or null when none is. */
  nextWriteAt(memberId: string): number | null {
    return this.#sql
      .exec<{ at: number | null }>(
        "SELECT min(next_attempt_at) AS at FROM google_writes WHERE member_id = ?",
        memberId,
      )
      .one().at;
  }

  /** Notes that an item was written, unless it changed since. */
  written({ member_id, item_id, version }: Write): void {
    this.#sql.exec(
      "DELETE FROM google_writes WHERE member_id = ? AND item_id = ? AND version = ?",
      member_id,
      item_id,
      version,
    );
  }

  /** Has nothing written to a member's calendar until a moment, as while Google can't be reached. */
  postpone(memberId: string, until: number): void {
    this.#sql.exec(
      "UPDATE google_writes SET next_attempt_at = ? WHERE member_id = ? AND next_attempt_at < ?",
      until,
      memberId,
      until,
    );
  }

  /** Has an item that couldn't be written tried again later, unless it changed since. */
  failed({ member_id, item_id, version, tries }: Write, now: number): void {
    this.#sql.exec(
      `UPDATE google_writes SET tries = tries + 1, next_attempt_at = ?
       WHERE member_id = ? AND item_id = ? AND version = ?`,
      now + delayAfter(tries + 1),
      member_id,
      item_id,
      version,
    );
  }

  #one(where: string, memberId: string, ...values: SqlStorageValue[]): Copy | null {
    const stored = first<StoredCopy>(this.#sql, copiesWhere(where), memberId, ...values);
    return stored && copyFrom(stored);
  }

  #all(where: string, memberId: string, ...values: SqlStorageValue[]): Copy[] {
    return this.#sql
      .exec<StoredCopy>(copiesWhere(where), memberId, ...values)
      .toArray()
      .map(copyFrom);
  }
}

type StoredCopy = {
  item_id: string;
  occurrence: string;
  event_id: string;
  etag: string | null;
  event: string | null;
};

const again = `ON CONFLICT (member_id, item_id)
  DO UPDATE SET version = version + 1, tries = 0, next_attempt_at = 0`;

const timed = "(instr(items.starts, 'T') OR instr(items.ends, 'T'))";

const seen = "(spaces.shared = 1 OR spaces.owner_id = google_connections.member_id)";

const inCalendar = `EXISTS (SELECT 1 FROM google_copies
  WHERE google_copies.member_id = google_connections.member_id
    AND google_copies.item_id = changed.id)`;

function copiesWhere(where: string): string {
  return `SELECT item_id, occurrence, event_id, etag, event FROM google_copies
    WHERE member_id = ? AND ${where}`;
}

function copyFrom({ item_id, occurrence, event_id, etag, event }: StoredCopy): Copy {
  const values = event === null ? null : (JSON.parse(event) as EventValues);
  return { itemId: item_id, occurrence, eventId: event_id, etag, event: values };
}
