import { connectionCodeFrom, connectionCodeLetters, limitsLiftAt, newId } from "@foyer/shared";
import { first, insert } from "./act";
import { hasLeftAllowlist, isOnAllowlist } from "./allowlist";
import { actionKept, actionLifetime } from "./connection-actions";
import { utcDay } from "./days";
import { isDailyLimit } from "./limits";
import { metered, type RowsUsed } from "./metered";
import { hashSecret, newSecret } from "./secrets";
import type { Member } from "./sessions";

const minute = 60 * 1000;
const day = 24 * 60 * minute;

/** How long a code that connects a program works. */
export const codeLifetime = 10 * minute;

/** How long a connection lasts without being used. */
export const connectionLifetimeUnused = 90 * day;

/** How long a removed connection is kept, so that its member can still take back what it did. */
export const removedConnectionLifetime = 30 * day;

/** How many programs can wait for someone to approve their code at once. Asking needs no key, so
 *  without a limit anyone could fill the household's storage. */
export const codesAtOnce = 20;

/** What all of a household's connections together may use of the free plan each day, by UTC. The
 *  rest stays for people. */
export const connectionsShare = { requests: 5_000, written: 20_000, read: 1_000_000 };

/** What connections used of their share on a day. */
export type ShareUsed = typeof connectionsShare;

/** A member's connection, as they see it. `lastUsedAt` is to within a minute, or null when it never
 *  was, and `removedAt` is null while it works. */
export type Connection = {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
  removedAt: number | null;
};

/** A program that shows its code, and its key, which works once someone approves the code. */
export type Asking = { key: string; code: string; expiresAt: number };

/** A connection made at once, and its key, which is never given again. */
export type MadeKey = { key: string; connection: Connection };

/** What became of a code: nobody has answered yet, a member turned it down, or whom the program
 *  now acts for. */
export type LoggedIn = "waiting" | "declined" | { member: Member };

/** Who a call acts for, and the storage it uses, which counts what it takes of the connections'
 *  share. */
export type Acting = {
  storage: DurableObjectStorage;
  member: Member;
  connection: { id: string; name: string; timeZone: string; createdAt: number };
};

/** What came of a call made with a key: what it answers, or that the key doesn't work, or that a
 *  daily limit is reached, the connections' share or the household's own, and until when. */
export type Acted<Answer> =
  | { is: "done"; answer: Answer }
  | { is: "unauthenticated" }
  | { is: "limited"; whose: "connections" | "household"; until: number; timeZone: string };

type ConnectionRow = {
  id: string;
  member_id: string;
  name: string;
  time_zone: string;
  created_at: number;
  last_used_at: number | null;
  removed_at: number | null;
};

const columns =
  "connections.id, connections.member_id, connections.name, time_zone, created_at, last_used_at, removed_at";

/** The programs that act in the household as its members: their keys, of which only a hash is kept,
 *  the codes that connect them, and what they use of their share of each day. None of it is ever
 *  sent to a device through sync. */
export class Connections {
  readonly #storage: DurableObjectStorage;
  readonly #householdId: string;
  readonly #people: string;
  #nextAt: number | null | undefined;

  /** `householdId` and `people` are as `Sessions` takes them. */
  constructor(storage: DurableObjectStorage, householdId: string, people: string) {
    this.#storage = storage;
    this.#householdId = householdId;
    this.#people = people;
  }

  /** Has a program with a checked name wait for a member to approve its code. Null when too many
   *  wait already. */
  async ask(name: string): Promise<Asking | null> {
    const key = newKey();
    const keyHash = await hashSecret(key);
    const now = Date.now();
    this.erase(now);
    const { sql } = this.#storage;
    const { waiting } = sql
      .exec<{ waiting: number }>("SELECT count(*) AS waiting FROM connection_requests")
      .one();
    if (waiting >= codesAtOnce) return null;
    let code = newCode();
    while (this.#asking(code, now)) code = newCode();
    const expiresAt = now + codeLifetime;
    insert(sql, "connection_requests", { code, name, key_hash: keyHash, expires_at: expiresAt });
    this.#nextAt = undefined;
    return { key, code, expiresAt };
  }

  /** What the program that shows a code is called, and the code as it shows it, or null when the
   *  code doesn't work any more. */
  lookUp(typed: string): { name: string; code: string } | null {
    const asking = this.#asking(typed, Date.now());
    return asking && { name: asking.name, code: asking.code };
  }

  /** Connects the program that shows a code as a member, whose days are those of a checked time
   *  zone. False when the code doesn't work any more. */
  approve(typed: string, memberId: string, timeZone: string): boolean {
    const now = Date.now();
    const asking = this.#asking(typed, now);
    if (!asking) return false;
    this.#storage.transactionSync(() => {
      this.#eraseCode(asking.code);
      this.#add({ memberId, name: asking.name, keyHash: asking.key_hash, timeZone }, now);
    });
    return true;
  }

  /** Turns down the program that shows a code, which stops working. False when it already had. */
  decline(typed: string): boolean {
    const asking = this.#asking(typed, Date.now());
    if (!asking) return false;
    this.#storage.sql.exec(
      "UPDATE connection_requests SET declined = 1 WHERE code = ?",
      asking.code,
    );
    return true;
  }

  /** What became of the code that was shown with a key, or null once neither works. A code that was
   *  turned down is erased once its program knows. */
  async loggedIn(key: string): Promise<LoggedIn | null> {
    const keyHash = await hashSecret(key);
    const { sql } = this.#storage;
    const asking = first<{ code: string; declined: number }>(
      sql,
      "SELECT code, declined FROM connection_requests WHERE key_hash = ? AND expires_at > ?",
      keyHash,
      Date.now(),
    );
    if (asking?.declined) {
      this.#eraseCode(asking.code);
      return "declined";
    }
    if (asking) return "waiting";
    const found = this.#withKey(this.#storage, keyHash, Date.now());
    return found && { member: found.member };
  }

  /** Makes a connection with a checked name for a member at once, whose days are those of a checked
   *  time zone, and gives its key. */
  async make(memberId: string, name: string, timeZone: string): Promise<MadeKey> {
    const key = newKey();
    const keyHash = await hashSecret(key);
    const connection = this.#add({ memberId, name, keyHash, timeZone }, Date.now());
    return { key, connection };
  }

  /** A member's connections: those that work, last used first, then those they removed, last removed
   *  first. */
  of(memberId: string): Connection[] {
    this.erase(Date.now());
    return this.#storage.sql
      .exec<ConnectionRow>(
        `SELECT ${columns} FROM connections WHERE member_id = ?
         ORDER BY removed_at IS NOT NULL, removed_at DESC, coalesce(last_used_at, created_at) DESC, id DESC`,
        memberId,
      )
      .toArray()
      .map(shown);
  }

  /** Removes one of a member's connections, whose key stops working. Does nothing to one that isn't
   *  theirs, or is removed already. */
  remove(memberId: string, id: string, sql = this.#storage.sql): void {
    sql.exec(
      "UPDATE connections SET removed_at = ? WHERE id = ? AND member_id = ? AND removed_at IS NULL",
      Date.now(),
      id,
      memberId,
    );
    this.#nextAt = undefined;
  }

  /** Has a connection that a member removed work again. False when it's erased, or would be as soon
   *  as it's back, unused for too long. */
  restore(memberId: string, id: string): boolean {
    const now = Date.now();
    this.erase(now);
    const restored = this.#storage.sql
      .exec(
        `UPDATE connections SET removed_at = NULL
         WHERE id = ? AND member_id = ? AND ${endsUnusedAt} > ? RETURNING id`,
        id,
        memberId,
        now,
      )
      .toArray();
    this.#nextAt = undefined;
    return restored.length > 0;
  }

  /** Ends every connection for good, and every code, as a restore does: one that was removed since
   *  the moment restored would work again. */
  endAll(): void {
    this.#storage.sql.exec("DELETE FROM connections");
    this.#storage.sql.exec("DELETE FROM connection_requests");
    this.#nextAt = undefined;
  }

  /** Does what a program asks with its key, as the member it acts for, and counts what that took of
   *  the connections' share. Refuses a key that doesn't work, and everything once a daily limit is
   *  reached. */
  async act<Answer>(
    key: string,
    call: (as: Acting) => Answer | Promise<Answer>,
  ): Promise<Acted<Answer>> {
    const keyHash = await hashSecret(key);
    const now = Date.now();
    const { storage, used } = metered(this.#storage);
    let timeZone = "";
    const limited = (whose: "connections" | "household") =>
      ({ is: "limited", whose, until: limitsLiftAt(now), timeZone }) as const;
    try {
      const found = this.#withKey(storage, keyHash, now);
      if (!found) return { is: "unauthenticated" };
      timeZone = found.connection.timeZone;
      if (isSpent(this.usedToday(now, storage.sql))) return limited("connections");
      try {
        this.#noteUse(storage.sql, found, now);
        return { is: "done", answer: await call({ storage, ...found }) };
      } finally {
        this.#count(used(), now);
      }
    } catch (error) {
      if (isDailyLimit(error)) return limited("household");
      throw error;
    }
  }

  /** One of a member's connections, removed or not, and the time zone its days are in, or null when
   *  they have none with this id. */
  ownedBy(memberId: string, id: string): { id: string; timeZone: string } | null {
    this.erase(Date.now());
    const found = first<ConnectionRow>(
      this.#storage.sql,
      `SELECT ${columns} FROM connections WHERE id = ? AND member_id = ?`,
      id,
      memberId,
    );
    return found && { id: found.id, timeZone: found.time_zone };
  }

  /** Notes that a connection did something, which is erased in time too. */
  didSomething(now: number): void {
    if (this.#nextAt === undefined) return;
    this.#nextAt = Math.min(this.#nextAt ?? Number.POSITIVE_INFINITY, now + actionKept);
  }

  /** What connections used of their share today, by UTC. */
  usedToday(now: number, sql = this.#storage.sql): ShareUsed {
    const used = first<ShareUsed>(
      sql,
      `SELECT requests, rows_written AS written, rows_read AS read
       FROM connection_usage WHERE day = ?`,
      utcDay(now),
    );
    return used ?? { requests: 0, written: 0, read: 0 };
  }

  /** When something here is next due to be erased, or null when nothing is. */
  nextAt(): number | null {
    if (this.#nextAt === undefined) {
      const { at } = this.#storage.sql
        .exec<{ at: number | null }>(
          `SELECT min(at) AS at FROM (
             SELECT min(expires_at) AS at FROM connection_requests
             UNION ALL SELECT min(${erasedAt}) FROM connections
             UNION ALL SELECT at + ${actionKept} FROM (
               SELECT at FROM connection_actions ORDER BY rowid LIMIT 1
             )
           )`,
        )
        .one();
      this.#nextAt = at;
    }
    return this.#nextAt;
  }

  /** Erases the codes that no longer work, the connections unused for too long, those removed long
   *  enough ago, and what was done too long ago to undo. */
  erase(now: number): void {
    const next = this.nextAt();
    if (next === null || next > now) return;
    const { sql } = this.#storage;
    sql.exec("DELETE FROM connection_requests WHERE expires_at <= ?", now);
    sql.exec(`DELETE FROM connections WHERE ${erasedAt} <= ?`, now);
    sql.exec("DELETE FROM connection_actions WHERE at <= ?", now - actionLifetime);
    this.#nextAt = undefined;
  }

  #asking(typed: string, now: number): { code: string; name: string; key_hash: string } | null {
    const code = connectionCodeFrom(typed);
    if (code === null) return null;
    return first(
      this.#storage.sql,
      `SELECT code, name, key_hash FROM connection_requests
       WHERE code = ? AND expires_at > ? AND declined = 0`,
      code,
      now,
    );
  }

  #eraseCode(code: string): void {
    this.#storage.sql.exec("DELETE FROM connection_requests WHERE code = ?", code);
    this.#nextAt = undefined;
  }

  #add(
    made: { memberId: string; name: string; keyHash: string; timeZone: string },
    now: number,
  ): Connection {
    const id = newId();
    insert(this.#storage.sql, "connections", {
      id,
      member_id: made.memberId,
      name: made.name,
      key_hash: made.keyHash,
      time_zone: made.timeZone,
      created_at: now,
    });
    this.#nextAt = undefined;
    return { id, name: made.name, createdAt: now, lastUsedAt: null, removedAt: null };
  }

  #withKey(
    { sql }: DurableObjectStorage,
    keyHash: string,
    now: number,
  ): (Omit<Acting, "storage"> & { lastUsedAt: number | null }) | null {
    const found = first<ConnectionRow & { member_name: string; email: string }>(
      sql,
      `SELECT ${columns}, people.name AS member_name, people.email
       FROM connections JOIN ${this.#people} AS people ON people.id = connections.member_id
       WHERE key_hash = ? AND removed_at IS NULL AND ${erasedAt} > ?`,
      keyHash,
      now,
    );
    if (!found) return null;
    if (!isOnAllowlist(found.email, this.#householdId)) {
      if (hasLeftAllowlist(found.email, this.#householdId)) this.#endAllOf(found.member_id);
      return null;
    }
    return {
      member: { id: found.member_id, name: found.member_name },
      connection: {
        id: found.id,
        name: found.name,
        timeZone: found.time_zone,
        createdAt: found.created_at,
      },
      lastUsedAt: found.last_used_at,
    };
  }

  #endAllOf(memberId: string): void {
    this.#storage.sql.exec("DELETE FROM connections WHERE member_id = ?", memberId);
    this.#nextAt = undefined;
  }

  #noteUse(
    sql: SqlStorage,
    { connection, lastUsedAt }: { connection: { id: string }; lastUsedAt: number | null },
    now: number,
  ): void {
    if (lastUsedAt !== null && lastUsedAt > now - minute) return;
    sql.exec("UPDATE connections SET last_used_at = ? WHERE id = ?", now, connection.id);
  }

  #count({ read, written }: RowsUsed, now: number): void {
    const { sql } = this.#storage;
    const today = utcDay(now);
    const own = 1;
    sql.exec("DELETE FROM connection_usage WHERE day < ?", today);
    sql.exec(
      `INSERT INTO connection_usage (day, requests, rows_written, rows_read) VALUES (?1, 1, ?2, ?3)
       ON CONFLICT (day) DO UPDATE SET requests = requests + 1,
         rows_written = rows_written + ?2, rows_read = rows_read + ?3`,
      today,
      written + own,
      read + own,
    );
  }
}

const endsUnusedAt = `coalesce(last_used_at, created_at) + ${connectionLifetimeUnused}`;
const erasedAt = `coalesce(removed_at + ${removedConnectionLifetime}, ${endsUnusedAt})`;

/** When a removed connection is erased, with what it did. */
export function erasedWhen({ removedAt }: Connection): number | null {
  return removedAt === null ? null : removedAt + removedConnectionLifetime;
}

function isSpent({ requests, written, read }: ShareUsed): boolean {
  return (
    requests >= connectionsShare.requests ||
    written >= connectionsShare.written ||
    read >= connectionsShare.read
  );
}

function shown({ id, name, created_at, last_used_at, removed_at }: ConnectionRow): Connection {
  return {
    id,
    name,
    createdAt: created_at,
    lastUsedAt: last_used_at,
    removedAt: removed_at,
  };
}

function newKey(): string {
  return `foyer_${newSecret()}`;
}

function newCode(): string {
  const { length } = connectionCodeLetters;
  const fair = 256 - (256 % length);
  let letters = "";
  while (letters.length < 8) {
    for (const byte of crypto.getRandomValues(new Uint8Array(8))) {
      if (byte < fair) letters += connectionCodeLetters[byte % length];
    }
  }
  return connectionCodeFrom(letters.slice(0, 8)) ?? newCode();
}
