import { type CalendarAnswer, readListedCalendar } from "../../google-calendar";
import { finds } from "../act";
import type { Access, CallBudget, Connection } from "./access";

/** Why nothing more can be asked of Google about a member's calendar in a run: it made all the
 *  calls it may, Google stopped letting Foyer in, the calendar is gone from the member's account, or
 *  they turned Google Calendar off meanwhile. */
export class Stop extends Error {
  readonly why: "out-of-calls" | "access-stopped" | "calendar-gone" | "turned-off";

  constructor(why: Stop["why"]) {
    super(`Nothing more can be asked of Google: ${why}`);
    this.why = why;
  }
}

/** Whose calendar it is, the time zone their times without one are in, and when they turned it on,
 *  in milliseconds since 1970. */
export type Whose = { memberId: string; timeZone: string; connectedAt: number };

/** The calendar called Foyer in a member's Google account, during one run. */
export class FoyerCalendar implements Whose {
  readonly memberId: string;
  readonly timeZone: string;
  readonly connectedAt: number;
  readonly #id: string;
  readonly #sql: SqlStorage;
  readonly #access: Access;
  readonly #budget: CallBudget;

  constructor(
    sql: SqlStorage,
    access: Access,
    budget: CallBudget,
    connection: Connection & { calendar_id: string },
  ) {
    this.memberId = connection.member_id;
    this.timeZone = connection.time_zone;
    this.connectedAt = connection.connected_at;
    this.#id = connection.calendar_id;
    this.#sql = sql;
    this.#access = access;
    this.#budget = budget;
  }

  /** Asks Google something about the calendar. Throws a `Stop` when nothing more can be asked. */
  async ask<Answer>(
    asking: (accessToken: string, calendarId: string) => Promise<CalendarAnswer<Answer>>,
  ): Promise<Exclude<CalendarAnswer<Answer>, { revoked: true }>> {
    const answer = await this.#access.call(this.memberId, this.#budget, (accessToken) =>
      asking(accessToken, this.#id),
    );
    const stillOn = finds(
      this.#sql,
      "SELECT 1 FROM google_connections WHERE member_id = ? AND calendar_id = ?",
      this.memberId,
      this.#id,
    );
    if (!stillOn) throw new Stop("turned-off");
    if ("outOfCalls" in answer) throw new Stop("out-of-calls");
    if ("revoked" in answer) throw new Stop("access-stopped");
    return answer;
  }

  /** Makes sure that events Google calls deleted were, before anything is deleted for them, and says
   *  whether Google could be asked. Throws a `Stop` when the whole calendar was deleted instead: for
   *  about a minute, Google still answers for it as if only its events were, and just the account's
   *  list of calendars leaves it out at once. */
  async isStillThere(): Promise<boolean> {
    const listed = await this.ask(readListedCalendar);
    if ("gone" in listed) throw new Stop("calendar-gone");
    if ("ok" in listed) return true;
    console.error(`Finding a Foyer calendar failed: ${problemIn(listed)}`);
    return false;
  }
}

/** What went wrong with a call to Google, for the log. */
export function problemIn(answer: object): string {
  return "failed" in answer ? String(answer.failed) : JSON.stringify(answer);
}
