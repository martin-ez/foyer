import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { RowKind } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import {
  type CalendarAnswer,
  calendarClient,
  calendarScope,
  deleteCalendar,
  type GoogleAnswer,
  grantedAccessFor,
  refreshAccess,
  revokeAccess,
} from "../../google-calendar";
import type { MovedGoogle } from "../../switch/new-store";
import { finds, first, insert } from "../act";
import { nextSeq } from "../spaces";

const minute = 60_000;

/** The longest to wait before trying again what keeps failing. */
export const longestDelay = 60 * minute;

/** How long to wait after failing this many times in a row: twice as long each time, up to an
 *  hour. */
export function delayAfter(failures: number): number {
  return Math.min(minute * 2 ** (failures - 1), longestDelay);
}

/** What became of connecting: connected, or refused because the person chose another Google account
 *  than the one they sign in with, or didn't let Foyer use calendars, or failed for another reason. */
export type Connected = "connected" | "other-account" | "no-access" | "failed";

/** What Google sent back when someone gave Foyer access, for the household to exchange, with
 *  Google's id for the account they sign in with. */
export type AccessGiven = {
  subject: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  /** The device's time zone. */
  timeZone: string;
};

/** A member's Foyer calendar, as the household uses it. */
export type Connection = {
  member_id: string;
  time_zone: string;
  connected_at: number;
  calendar_id: string | null;
  sync_token: string | null;
  /** When it was last read, or last asked for while Google hasn't made it, or null for never. */
  read_at: number | null;
};

/** The answer instead of Google's when a run has made all the calls to Google it may. */
export type OutOfCalls = { outOfCalls: true };

/** How many calls to Google are left to make. */
export type CallBudget = { left: number };

/** Every connection Google still accepts, those read longest ago first. */
export function connectionsOf(sql: SqlStorage): Connection[] {
  return sql
    .exec<Connection>(
      `SELECT member_id, time_zone, connected_at, calendar_id, sync_token, read_at
       FROM google_connections WHERE state = ? ORDER BY read_at IS NOT NULL, read_at, member_id`,
      GoogleConnectionState.CONNECTED,
    )
    .toArray();
}

/** Turns Google Calendar off for a member, forgetting what Foyer kept of it. Their access is ended
 *  later, once the calendar Foyer made is deleted, unless `keepCalendar`. A restored copy holds no
 *  access, so until they connect again there's none to end, and their calendar stays. */
export function turnOff(
  sql: SqlStorage,
  memberId: string,
  { keepCalendar = false }: { keepCalendar?: boolean } = {},
): void {
  const known = first<{ refresh_token: string; calendar_id: string | null }>(
    sql,
    "SELECT refresh_token, calendar_id FROM google_connections WHERE member_id = ?",
    memberId,
  );
  if (!known) return;
  if (known.refresh_token !== "") {
    sql.exec(
      `INSERT OR REPLACE INTO google_revocations
         (refresh_token, member_id, calendar_id, tries, next_attempt_at) VALUES (?, ?, ?, 0, 0)`,
      known.refresh_token,
      memberId,
      keepCalendar ? null : known.calendar_id,
    );
  }
  for (const table of ["google_connections", "google_copies", "google_writes"]) {
    sql.exec(`DELETE FROM ${table} WHERE member_id = ?`, memberId);
  }
  const seq = nextSeq(sql);
  sql.exec(
    `INSERT INTO gone (kind, id, seq, member_id) VALUES (${RowKind.GOOGLE_CONNECTION}, ?, ?, ?)`,
    memberId,
    seq,
    memberId,
  );
  sql.exec(
    `INSERT INTO gone (kind, id, seq, member_id)
     SELECT ${RowKind.OTHER_CALENDAR}, id, ?, member_id FROM other_calendars WHERE member_id = ?`,
    seq,
    memberId,
  );
  sql.exec(
    "DELETE FROM other_events WHERE calendar_id IN (SELECT id FROM other_calendars WHERE member_id = ?)",
    memberId,
  );
  sql.exec("DELETE FROM other_calendars WHERE member_id = ?", memberId);
}

/** Turns Google Calendar off for everyone, as when the household's items are about to be replaced. */
export function turnOffForAll(sql: SqlStorage): void {
  const members = sql
    .exec<{ member_id: string }>("SELECT member_id FROM google_connections")
    .toArray();
  for (const { member_id } of members) turnOff(sql, member_id);
}

/** Holds each member's access to their Google account, and calls Google with it, counting the calls. */
export class Access {
  readonly #storage: DurableObjectStorage;
  readonly #sql: SqlStorage;
  readonly #todaysAppUses: (memberId: string) => Promise<boolean>;

  /** `todaysAppUses` says whether today's app goes on using the access a member gave, so that it
   *  mustn't be ended. */
  constructor(
    storage: DurableObjectStorage,
    todaysAppUses: (memberId: string) => Promise<boolean>,
  ) {
    this.#storage = storage;
    this.#sql = storage.sql;
    this.#todaysAppUses = todaysAppUses;
  }

  /** Takes the access members gave in today's app, and the other calendars they show there, as if
   *  each turned Google Calendar on now. */
  take({ connections, otherCalendars }: MovedGoogle): void {
    const seq = nextSeq(this.#sql);
    for (const { connected, ...connection } of connections) {
      const { CONNECTED, NEEDS_CONNECTING_AGAIN } = GoogleConnectionState;
      const state = connected === 1 ? CONNECTED : NEEDS_CONNECTING_AGAIN;
      const row = { ...connection, state, connected_at: Date.now(), seq };
      insert(this.#sql, "google_connections", row);
    }
    for (const calendar of otherCalendars) {
      insert(this.#sql, "other_calendars", { ...calendar, seq });
    }
  }

  /** Exchanges what Google sent back for access to a member's calendars, and keeps it. One who
   *  connects again goes on with the calendar they have, read at the next run. */
  async connect(memberId: string, given: AccessGiven): Promise<Connected> {
    const client = calendarClient();
    if (!client) return "failed";
    let granted: Awaited<ReturnType<typeof grantedAccessFor>>;
    try {
      granted = await grantedAccessFor(client, given);
    } catch (error) {
      console.error(`Connecting Google Calendar failed: ${error}`);
      return "failed";
    }
    if (granted.subject !== given.subject) return "other-account";
    if (!granted.scopes.includes(calendarScope)) return "no-access";
    if (!granted.refreshToken) {
      console.error("Connecting Google Calendar failed: Google sent no refresh token");
      return "failed";
    }
    const access = {
      state: GoogleConnectionState.CONNECTED,
      scopes: granted.scopes.join(" "),
      refresh_token: granted.refreshToken,
      access_token: granted.accessToken,
      access_token_expires_at: granted.expiresAt,
      read_at: null,
    };
    this.#storage.transactionSync(() => {
      const seq = nextSeq(this.#sql);
      const again = finds(
        this.#sql,
        "SELECT 1 FROM google_connections WHERE member_id = ?",
        memberId,
      );
      if (!again) {
        const { timeZone: time_zone } = given;
        const member = { member_id: memberId, time_zone, connected_at: Date.now() };
        insert(this.#sql, "google_connections", { ...member, ...access, seq });
        return;
      }
      const columns = Object.keys(access).map((column) => `${column} = ?`);
      this.#sql.exec(
        `UPDATE google_connections SET ${columns.join(", ")}, seq = ? WHERE member_id = ?`,
        ...Object.values(access),
        seq,
        memberId,
      );
    });
    return "connected";
  }

  /** The permissions a member gave, or null for one who isn't connected. */
  scopesOf(memberId: string): string[] | null {
    const known = first<{ scopes: string }>(
      this.#sql,
      "SELECT scopes FROM google_connections WHERE member_id = ? AND state = ?",
      memberId,
      GoogleConnectionState.CONNECTED,
    );
    return known?.scopes.split(" ") ?? null;
  }

  /** Notes that Google stopped letting Foyer in, until the member connects again. */
  stopped(memberId: string): void {
    this.#storage.transactionSync(() => {
      this.#sql.exec(
        `UPDATE google_connections SET state = ?, access_token = NULL,
           access_token_expires_at = NULL, seq = ?
         WHERE member_id = ? AND state = ?`,
        GoogleConnectionState.NEEDS_CONNECTING_AGAIN,
        nextSeq(this.#sql),
        memberId,
        GoogleConnectionState.CONNECTED,
      );
    });
  }

  /** Calls Google with a member's access, refreshing it when it has run out, while the budget
   *  lasts. */
  async call<Answer>(
    memberId: string,
    budget: CallBudget,
    asking: (accessToken: string) => Promise<CalendarAnswer<Answer>>,
  ): Promise<CalendarAnswer<Answer> | OutOfCalls> {
    const held = first<{ access_token: string | null; access_token_expires_at: number | null }>(
      this.#sql,
      "SELECT access_token, access_token_expires_at FROM google_connections WHERE member_id = ?",
      memberId,
    );
    if (held?.access_token && (held.access_token_expires_at ?? 0) > Date.now() + minute) {
      const { access_token } = held;
      const answer = await spend(budget, () => asking(access_token));
      if (!("unauthorized" in answer)) return answer;
    }
    const refreshed = await this.#refresh(memberId, budget);
    if (!("ok" in refreshed)) return refreshed;
    const again = await spend(budget, () => asking(refreshed.ok));
    return "unauthorized" in again ? { failed: "Google didn't accept a new access token" } : again;
  }

  /** Deletes the calendars of members who turned Google Calendar off, and ends the access they gave,
   *  as far as that's due and the budget lasts. */
  async endWhatIsDue(budget: CallBudget): Promise<void> {
    const due = this.#sql
      .exec<Revocation>(
        `SELECT refresh_token, member_id, calendar_id, tries FROM google_revocations
         WHERE next_attempt_at <= ? ORDER BY next_attempt_at, refresh_token`,
        Date.now(),
      )
      .toArray();
    for (const revocation of due) {
      if (budget.left <= 0) return;
      const { refresh_token, tries } = revocation;
      const ended = await this.#end(revocation, budget);
      if ("outOfCalls" in ended) return;
      if ("failed" in ended) {
        console.error(`Ending access to a Google account failed: ${ended.failed}`);
        this.#sql.exec(
          `UPDATE google_revocations SET tries = tries + 1, next_attempt_at = ?
           WHERE refresh_token = ?`,
          Date.now() + delayAfter(tries + 1),
          refresh_token,
        );
      } else {
        this.#sql.exec("DELETE FROM google_revocations WHERE refresh_token = ?", refresh_token);
      }
    }
  }

  /** When access is next to be ended, or null when none is. */
  nextEndAt(): number | null {
    return this.#sql
      .exec<{ at: number | null }>("SELECT min(next_attempt_at) AS at FROM google_revocations")
      .one().at;
  }

  async #end(
    { refresh_token, member_id, calendar_id }: Revocation,
    budget: CallBudget,
  ): Promise<GoogleAnswer<null> | OutOfCalls> {
    if (calendar_id !== null) {
      const client = calendarClient();
      if (!client) return { failed: "Google isn't set up" };
      const access = await spend(budget, () => refreshAccess(client, refresh_token));
      if ("revoked" in access) return { ok: null };
      if (!("ok" in access)) return access;
      const { accessToken } = access.ok;
      const deleted = await spend(budget, () => deleteCalendar(accessToken, calendar_id));
      if ("outOfCalls" in deleted) return deleted;
      if (!("ok" in deleted || "gone" in deleted)) {
        return { failed: "failed" in deleted ? deleted.failed : JSON.stringify(deleted) };
      }
      this.#sql.exec(
        "UPDATE google_revocations SET calendar_id = NULL WHERE refresh_token = ?",
        refresh_token,
      );
    }
    if (this.scopesOf(member_id) || (await this.#todaysAppUses(member_id))) return { ok: null };
    return spend(budget, () => revokeAccess(refresh_token));
  }

  async #refresh(
    memberId: string,
    budget: CallBudget,
  ): Promise<CalendarAnswer<string> | OutOfCalls> {
    const client = calendarClient();
    const connection = first<{ refresh_token: string }>(
      this.#sql,
      "SELECT refresh_token FROM google_connections WHERE member_id = ? AND state = ?",
      memberId,
      GoogleConnectionState.CONNECTED,
    );
    if (!client || !connection) return { failed: "The member isn't connected to Google" };
    const { refresh_token } = connection;
    const refreshed = await spend(budget, () => refreshAccess(client, refresh_token));
    if (!("ok" in refreshed)) return refreshed;
    const { accessToken, expiresAt } = refreshed.ok;
    this.#sql.exec(
      `UPDATE google_connections SET access_token = ?, access_token_expires_at = ?
       WHERE member_id = ? AND refresh_token = ?`,
      accessToken,
      expiresAt,
      memberId,
      refresh_token,
    );
    return { ok: accessToken };
  }
}

type Revocation = {
  refresh_token: string;
  member_id: string;
  calendar_id: string | null;
  tries: number;
};

function spend<Answer>(
  budget: CallBudget,
  asking: () => Promise<Answer>,
): Promise<Answer | OutOfCalls> {
  if (budget.left <= 0) return Promise.resolve({ outOfCalls: true });
  budget.left -= 1;
  return asking();
}
