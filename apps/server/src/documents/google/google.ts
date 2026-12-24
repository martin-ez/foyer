import { dayOf } from "@foyer/shared/documents";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { createCalendar } from "../../google-calendar";
import type { MovedGoogle } from "../../switch/new-store";
import { finds } from "../act";
import { latestSeq } from "../rows";
import { nextSeq } from "../spaces";
import {
  Access,
  type AccessGiven,
  type CallBudget,
  type Connected,
  type Connection,
  connectionsOf,
  longestDelay,
  turnOff,
  turnOffForAll,
} from "./access";
import { FoyerCalendar, problemIn, Stop } from "./calendar";
import { Copies } from "./copies";
import { type Listing, OtherCalendars, type OtherCalendarsProblem } from "./other-calendars";
import { Reader } from "./reading";
import { whenBetween } from "./times";
import { Writer } from "./writing";

const minute = 60_000;

const readIntervals = { whileOpen: minute, whileClosed: 15 * minute };

const leaversCheckInterval = 10 * minute;

const callsPerRun = 40;

const mostRunsInARow = 15;

const leaversCheckedAt = "google-leavers-checked-at";

/** What keeping calendars in step needs from the store it's part of. */
export type Surroundings = {
  /** The ids of the lines someone is writing in. */
  heldLines: () => ReadonlySet<string>;
  /** Whether a member has Foyer open. */
  isHere: (memberId: string) => boolean;
  /** Sends the connected devices what changed after a number. */
  sendChanges: (after: number) => void;
  /** Which of these members have left the household. */
  whoLeft: (memberIds: string[]) => Promise<string[]>;
  /** Google's ids for the calendars today's app made. */
  todaysCalendars: () => Promise<string[]>;
  /** Whether today's app goes on using the access a member gave Foyer. */
  todaysAppUses: (memberId: string) => Promise<boolean>;
  /** Whether the store holds only a copy of the household's data, so it never gets access to
   *  anyone's Google account. */
  holdsCopy: boolean;
};

/** How Google Calendar stands in the household: whether its members can turn it on, how many did,
 *  how many of those have to connect again, and what's still to be made, written and deleted in
 *  Google. */
export type GoogleStanding = {
  on: boolean;
  people: number;
  toConnectAgain: number;
  calendarsToMake: number;
  toWrite: number;
  calendarsToDelete: number;
};

/** Keeps what each member sees in step with a calendar called Foyer in their Google account, both
 *  ways, and shows them their other calendars. The store runs it when `nextAt` says. */
export class Google {
  readonly #storage: DurableObjectStorage;
  readonly #sql: SqlStorage;
  readonly #around: Surroundings;
  readonly #access: Access;
  readonly #copies: Copies;
  readonly #others: OtherCalendars;
  #notBefore = 0;
  #runsInARow = 0;

  constructor(storage: DurableObjectStorage, around: Surroundings) {
    this.#storage = storage;
    this.#sql = storage.sql;
    this.#around = around;
    this.#access = new Access(storage, around.todaysAppUses);
    this.#copies = new Copies(storage.sql);
    this.#others = new OtherCalendars(storage, this.#access);
  }

  /** Whether the household's members can turn on Google Calendar. */
  isAllowed(): boolean {
    return finds(this.#sql, "SELECT 1 FROM household WHERE google_calendar != 0");
  }

  /** Lets the household's members turn on Google Calendar, or no longer. */
  async allow(allowed: boolean): Promise<void> {
    await this.#sending(async () => this.#storage.transactionSync(() => this.#allow(allowed)));
  }

  /** Turns Google Calendar on for the household, with the access its members gave in today's app.
   *  Does nothing once it's on, so whoever turned it off since stays without it. Takes nobody's
   *  access while the store holds a copy. */
  async turnOnWith(moved: MovedGoogle): Promise<void> {
    if (this.isAllowed()) return;
    await this.#sending(async () =>
      this.#storage.transactionSync(() => {
        this.#allow(true);
        if (!this.#around.holdsCopy) this.#access.take(moved);
      }),
    );
  }

  /** Turns Google Calendar off for the household and everyone in it, once what changed in their
   *  Foyer calendars since they were last read is taken in, as far as Google answers. */
  async turnOffForHousehold(): Promise<void> {
    if (!this.isAllowed()) return;
    const budget = { left: callsPerRun };
    await this.#sending(async () => {
      for (const connection of connectionsOf(this.#sql)) {
        const { calendar_id } = connection;
        if (calendar_id === null) continue;
        try {
          await this.#read(this.#toolsFor(connection, calendar_id, budget).reader, connection);
        } catch (error) {
          console.error(`Reading a Foyer calendar for the last time failed: ${error}`);
        }
      }
      this.#storage.transactionSync(() => {
        turnOffForAll(this.#sql);
        this.#allow(false);
      });
    });
  }

  /** How Google Calendar stands in the household. */
  standing(): GoogleStanding {
    const { CONNECTED } = GoogleConnectionState;
    const counts = this.#sql
      .exec<Omit<GoogleStanding, "on">>(
        `SELECT
           (SELECT count(*) FROM google_connections) AS people,
           (SELECT count(*) FROM google_connections WHERE state != ?1) AS toConnectAgain,
           (SELECT count(*) FROM google_connections
             WHERE state = ?1 AND calendar_id IS NULL) AS calendarsToMake,
           (SELECT count(*) FROM google_writes JOIN google_connections USING (member_id)
             WHERE state = ?1) AS toWrite,
           (SELECT count(*) FROM google_revocations
             WHERE calendar_id IS NOT NULL) AS calendarsToDelete`,
        CONNECTED,
      )
      .one();
    return { on: this.isAllowed(), ...counts };
  }

  /** Turns Google Calendar on for a member with what Google sent back, or connects them again. Fails
   *  while the store holds a copy. */
  async connect(memberId: string, given: AccessGiven): Promise<Connected> {
    if (!this.isAllowed() || this.#around.holdsCopy) return "failed";
    const connected = await this.#sending(() => this.#access.connect(memberId, given));
    if (connected === "connected") this.#others.readSoon(memberId);
    return connected;
  }

  /** Turns Google Calendar off for a member. */
  async turnOff(memberId: string): Promise<void> {
    await this.#sending(async () => this.#turnOff(memberId));
  }

  /** The calendars in a member's Google account but Foyer's. */
  async listOthers(memberId: string): Promise<Listing[] | OtherCalendarsProblem> {
    const foyers = await this.#foyers();
    return this.#sending(() => this.#others.list(memberId, foyers));
  }

  /** Shows a member one of the calendars in their Google account. */
  async showOther(
    memberId: string,
    googleCalendarId: string,
  ): Promise<{ id: string } | OtherCalendarsProblem> {
    const foyers = await this.#foyers();
    return this.#sending(() => this.#others.show(memberId, googleCalendarId, foyers));
  }

  /** Stops showing a member one of their other calendars. */
  async hideOther(memberId: string, otherCalendarId: string): Promise<void> {
    await this.#sending(async () => this.#others.hide(memberId, otherCalendarId));
  }

  /** Shows a member's other calendars in the month too, or no longer. */
  async setOthersInMonth(memberId: string, shown: boolean): Promise<void> {
    await this.#sending(async () => this.#others.setInMonth(memberId, shown));
  }

  /** Has everything that changed after a number written to the calendars it belongs in. */
  householdChanged(after: number): void {
    this.#copies.queueChanged(after);
  }

  /** When there's next something to do, in milliseconds since 1970, or null when there's nothing. */
  nextAt(): number | null {
    const times = [this.#access.nextEndAt()];
    for (const connection of connectionsOf(this.#sql)) {
      const { member_id, calendar_id } = connection;
      const isHere = this.#around.isHere(member_id);
      times.push(nextReadAt(connection, isHere), this.#others.nextReadAt(member_id, isHere));
      if (calendar_id !== null) {
        times.push(this.#copies.nextWriteAt(member_id), this.#copies.nextOverAt(member_id));
      }
    }
    const next = times.filter((at) => at !== null);
    return next.length === 0 ? null : Math.max(this.#notBefore, Math.min(...next));
  }

  /** Does what there is to do, as far as the calls one run may make to Google go. After many runs in
   *  a row that all left something to do, waits a minute. */
  async run(): Promise<void> {
    const budget = { left: callsPerRun };
    await this.#turnOffForLeavers();
    for (const connection of connectionsOf(this.#sql)) {
      await this.#sending(() => this.#keepInStep(connection, budget));
    }
    await this.#access.endWhatIsDue(budget);
    const isMoreDue = (this.nextAt() ?? Number.POSITIVE_INFINITY) <= Date.now();
    this.#runsInARow = isMoreDue ? this.#runsInARow + 1 : 0;
    if (this.#runsInARow < mostRunsInARow) return;
    this.#runsInARow = 0;
    this.#waitAMinute();
  }

  async #keepInStep(connection: Connection, budget: CallBudget): Promise<void> {
    const { member_id: memberId } = connection;
    const isHere = this.#around.isHere(memberId);
    try {
      const isReadDue = nextReadAt(connection, isHere) <= Date.now();
      let { calendar_id } = connection;
      if (calendar_id === null && isReadDue) {
        calendar_id = await this.#makeCalendar(connection, budget);
      }
      if (calendar_id !== null) {
        const { foyer, reader } = this.#toolsFor(connection, calendar_id, budget);
        if (isReadDue && !(await this.#read(reader, connection))) return;
        if (!(await reader.moveOn())) this.#waitAMinute();
        await new Writer(this.#sql, this.#copies, foyer, reader).writeAll();
      }
      await this.#others.readDue(memberId, isHere, budget);
    } catch (error) {
      if (!(error instanceof Stop)) {
        console.error(`Keeping a Foyer calendar in step failed: ${error}`);
        this.#waitAMinute();
      } else if (error.why === "access-stopped") {
        this.#access.stopped(memberId);
      } else if (error.why === "calendar-gone") {
        this.#turnOff(memberId, { keepCalendar: true });
      }
    }
  }

  #toolsFor(connection: Connection, calendar_id: string, budget: CallBudget) {
    const about = { ...connection, calendar_id };
    const foyer = new FoyerCalendar(this.#sql, this.#access, budget, about);
    const { heldLines } = this.#around;
    return { foyer, reader: new Reader(this.#storage, this.#copies, foyer, heldLines) };
  }

  async #read(reader: Reader, { member_id, sync_token }: Connection): Promise<boolean> {
    const read = await reader.read(sync_token);
    if (read === "gone") throw new Stop("calendar-gone");
    if (read === "failed") this.#triedToRead(member_id);
    return read === "read";
  }

  async #makeCalendar(connection: Connection, budget: CallBudget): Promise<string | null> {
    const { member_id: memberId, time_zone: timeZone } = connection;
    const made = await this.#access.call(memberId, budget, (access) =>
      createCalendar(access, { name: "Foyer", timeZone }),
    );
    if ("outOfCalls" in made) throw new Stop("out-of-calls");
    if ("revoked" in made) throw new Stop("access-stopped");
    if (!("ok" in made)) {
      console.error(`Making a Foyer calendar failed: ${problemIn(made)}`);
      this.#storage.transactionSync(() => {
        this.#sql.exec(
          `UPDATE google_connections SET read_at = ?, seq = ?
           WHERE member_id = ? AND calendar_id IS NULL`,
          Date.now(),
          nextSeq(this.#sql),
          memberId,
        );
      });
      return null;
    }
    const isKept = this.#storage.transactionSync(() =>
      this.#sql
        .exec(
          `UPDATE google_connections SET calendar_id = ?, seq = ?
           WHERE member_id = ? AND calendar_id IS NULL RETURNING member_id`,
          made.ok,
          nextSeq(this.#sql),
          memberId,
        )
        .toArray(),
    );
    if (isKept.length === 0) {
      this.#sql.exec(
        "UPDATE google_revocations SET calendar_id = ? WHERE member_id = ? AND calendar_id IS NULL",
        made.ok,
        memberId,
      );
      return null;
    }
    const now = Date.now();
    this.#copies.queueAll(memberId, dayOf(whenBetween(now, now, timeZone).starts));
    return made.ok;
  }

  async #turnOffForLeavers(): Promise<void> {
    const { kv } = this.#storage;
    const now = Date.now();
    if ((kv.get<number>(leaversCheckedAt) ?? 0) + leaversCheckInterval > now) return;
    const members = this.#sql
      .exec<{ member_id: string }>("SELECT member_id FROM google_connections")
      .toArray()
      .map(({ member_id }) => member_id);
    if (members.length === 0) return;
    try {
      const left = await this.#around.whoLeft(members);
      for (const memberId of left) this.#turnOff(memberId, { keepCalendar: true });
      kv.put(leaversCheckedAt, now);
    } catch (error) {
      console.error(`Looking for members who left failed: ${error}`);
    }
  }

  async #foyers(): Promise<Set<string>> {
    const own = this.#sql
      .exec<{ id: string }>(
        `SELECT calendar_id AS id FROM google_connections WHERE calendar_id IS NOT NULL
         UNION SELECT calendar_id FROM google_revocations WHERE calendar_id IS NOT NULL`,
      )
      .toArray()
      .map(({ id }) => id);
    return new Set([...own, ...(await this.#around.todaysCalendars())]);
  }

  #allow(allowed: boolean): void {
    const seq = nextSeq(this.#sql);
    this.#sql.exec("UPDATE household SET google_calendar = ?, seq = ?", allowed ? 1 : 0, seq);
  }

  #turnOff(memberId: string, how?: { keepCalendar: boolean }): void {
    this.#storage.transactionSync(() => turnOff(this.#sql, memberId, how));
  }

  #triedToRead(memberId: string): void {
    const now = Date.now();
    this.#sql.exec("UPDATE google_connections SET read_at = ? WHERE member_id = ?", now, memberId);
  }

  #waitAMinute(): void {
    this.#notBefore = Date.now() + minute;
  }

  async #sending<Answer>(doing: () => Promise<Answer>): Promise<Answer> {
    const before = latestSeq(this.#sql);
    try {
      return await doing();
    } finally {
      this.#around.sendChanges(before);
    }
  }
}

function nextReadAt(connection: Connection, isHere: boolean): number {
  const { calendar_id, connected_at, read_at } = connection;
  if (read_at === null) return 0;
  const interval = isHere ? readIntervals.whileOpen : readIntervals.whileClosed;
  if (calendar_id !== null) return read_at + interval;
  const refusedFor = read_at - connected_at;
  return read_at + Math.max(interval, Math.min(refusedFor, longestDelay));
}
