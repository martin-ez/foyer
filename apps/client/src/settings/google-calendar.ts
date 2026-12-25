import { Code, ConnectError } from "@connectrpc/connect";
import type {
  GoogleConnectionState,
  ListedCalendar,
} from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { Store } from "../frame/store";
import type { Rows } from "../sync/rows";

/** What this device asks the backend about Google Calendar, for whoever is signed in. */
export type GoogleCalendarCalls = {
  /** Gives the address where they let Foyer in. */
  startConnecting(timeZone: string): Promise<string>;
  turnOff(): Promise<void>;
  listOtherCalendars(): Promise<ListedCalendar[]>;
  /** Gives the id of the other calendar that shows it. */
  showOtherCalendar(googleCalendarId: string): Promise<string>;
  hideOtherCalendar(otherCalendarId: string): Promise<void>;
  /** Shows their other calendars in the calendar's month too, or no longer. */
  setOthersInMonth(shown: boolean): Promise<void>;
};

/** One of a person's other calendars in Google, and whether they see it in Foyer. */
export type OtherCalendarChoice = { googleId: string; name: string; shown: boolean };

/** What's known of a person's other calendars: the last list read, or null before any was, and why
 *  the last try to read it failed. */
export type KnownCalendars = {
  calendars: OtherCalendarChoice[] | null;
  problem: "not-allowed" | "failed" | null;
};

/** How Google Calendar is for a member, or null while it's off, for them or for the household. */
export function googleStateOf(rows: Rows, memberId: string): GoogleConnectionState | null {
  if (!rows.household?.googleCalendar) return null;
  return rows.googleConnection.get(memberId)?.state ?? null;
}

const didNotConnect = "Connecting didn’t work. Try again.";

const onlyACopy =
  "This preview holds a copy of your household’s data, so it doesn’t connect to Google.";

/** Says why Google returned without letting Foyer in, from the backend's name for it. */
export function connectingProblem(error: string): string {
  if (error === "other-account") {
    return "That’s another Google account. Choose the one you sign in to Foyer with.";
  }
  if (error === "no-access") {
    return "Foyer didn’t get everything it asked for. Try again, and allow all of it.";
  }
  return didNotConnect;
}

/** What the row that leads to the other calendars says: how many show, `showing` by this device's
 *  copy while Google hasn't said how many there are. */
export function shownWords({ calendars }: KnownCalendars, showing: number): string {
  if (!calendars) return showing === 0 ? "" : `${showing} shown`;
  const shown = calendars.filter((each) => each.shown).length;
  return `${shown} of ${calendars.length} shown`;
}

/** Turns Google Calendar on and off for whoever is signed in, and shows and hides their other
 *  calendars. A switch follows the finger at once, and goes back if it didn't work. */
export class GoogleCalendar {
  /** What the switch was just set to, or null once the household says how it is. */
  readonly turning = new Store<boolean | null>(null);
  /** Why turning it on or off last failed, in words, or null. */
  readonly problem = new Store<string | null>(null);
  readonly others = new Store<KnownCalendars>({ calendars: null, problem: null });
  /** Whether the month was just set to show the other calendars, or null once the household says. */
  readonly inMonth = new Store<boolean | null>(null);
  readonly #calls: GoogleCalendarCalls;
  readonly #leaveFor: (address: string) => void;
  readonly #otherIds = new Map<string, string>();
  readonly #changing = new Map<string, Promise<void>>();
  #round = 0;
  #readingRound: number | null = null;
  #isSettingMonth = false;

  /** `leaveFor` opens an address in place of the app. */
  constructor(calls: GoogleCalendarCalls, leaveFor: (address: string) => void) {
    this.#calls = calls;
    this.#leaveFor = leaveFor;
  }

  /** Leaves for Google, to let Foyer in, for the first time or again. */
  async connect(timeZone: string): Promise<void> {
    if (this.turning.get()) return;
    this.problem.set(null);
    this.turning.set(true);
    try {
      this.#leaveFor(await this.#calls.startConnecting(timeZone));
    } catch (error) {
      this.turning.set(null);
      this.problem.set(isRefusal(error) ? onlyACopy : didNotConnect);
    }
  }

  async turnOff(): Promise<void> {
    this.problem.set(null);
    this.turning.set(false);
    try {
      await this.#calls.turnOff();
      this.#forgetOthers();
    } catch {
      this.turning.set(null);
      this.problem.set("Turning it off didn’t work. Try again.");
    }
  }

  /** Takes in that the household said how it is, or that someone is back from Google. */
  settled(): void {
    this.turning.set(null);
  }

  /** Forgets what went wrong, once the person has left Settings. */
  left(): void {
    this.problem.set(null);
  }

  /** Forgets all it knows, once the person has signed out. */
  signedOut(): void {
    this.settled();
    this.left();
    this.inMonth.set(null);
    this.#forgetOthers();
  }

  /** Reads which calendars there are in the person's Google account. */
  async read(): Promise<void> {
    const round = this.#round;
    if (this.#readingRound === round || this.#changing.size > 0) return;
    this.#readingRound = round;
    try {
      const listed = await this.#calls.listOtherCalendars();
      if (round !== this.#round) return;
      this.#otherIds.clear();
      for (const { googleCalendarId, otherCalendarId } of listed) {
        if (otherCalendarId !== "") this.#otherIds.set(googleCalendarId, otherCalendarId);
      }
      const calendars = listed.map(({ googleCalendarId, name, otherCalendarId }) => ({
        googleId: googleCalendarId,
        name,
        shown: otherCalendarId !== "",
      }));
      this.others.set({ calendars, problem: null });
    } catch (error) {
      if (round !== this.#round) return;
      const { calendars } = this.others.get();
      this.others.set({ calendars, problem: isRefusal(error) ? "not-allowed" : "failed" });
    } finally {
      if (this.#readingRound === round) this.#readingRound = null;
    }
  }

  /** Shows one of the person's other calendars, or hides it, after what they last asked of it.
   *  Gives whether it worked. */
  async show(googleId: string, shown: boolean): Promise<boolean> {
    this.#round += 1;
    this.#mark(googleId, shown);
    const before = this.#changing.get(googleId);
    let worked = true;
    const change = (async () => {
      await before;
      try {
        await this.#change(googleId, shown);
      } catch {
        worked = false;
      }
    })();
    this.#changing.set(googleId, change);
    await change;
    if (this.#changing.get(googleId) !== change) return true;
    this.#changing.delete(googleId);
    this.#mark(googleId, this.#otherIds.has(googleId));
    return worked;
  }

  /** Shows the other calendars in the month too, or no longer, as they last asked. Gives whether it
   *  worked. */
  async showInMonth(shown: boolean): Promise<boolean> {
    this.inMonth.set(shown);
    if (this.#isSettingMonth) return true;
    this.#isSettingMonth = true;
    try {
      let sent: boolean | null = null;
      let wanted: boolean | null = shown;
      while (wanted !== null && wanted !== sent) {
        await this.#calls.setOthersInMonth(wanted);
        sent = wanted;
        wanted = this.inMonth.get();
      }
      return true;
    } catch {
      this.inMonth.set(null);
      return false;
    } finally {
      this.#isSettingMonth = false;
    }
  }

  /** Takes in that the household said whether the month shows them, unless it's still being told. */
  monthSettled(): void {
    if (!this.#isSettingMonth) this.inMonth.set(null);
  }

  async #change(googleId: string, shown: boolean): Promise<void> {
    const otherId = this.#otherIds.get(googleId);
    if (shown && otherId === undefined) {
      this.#otherIds.set(googleId, await this.#calls.showOtherCalendar(googleId));
    } else if (!shown && otherId !== undefined) {
      await this.#calls.hideOtherCalendar(otherId);
      this.#otherIds.delete(googleId);
    }
  }

  #forgetOthers(): void {
    this.#round += 1;
    this.#otherIds.clear();
    this.others.set({ calendars: null, problem: null });
  }

  #mark(googleId: string, shown: boolean): void {
    const { calendars, problem } = this.others.get();
    if (!calendars) return;
    this.others.set({
      calendars: calendars.map((each) => (each.googleId === googleId ? { ...each, shown } : each)),
      problem,
    });
  }
}

function isRefusal(error: unknown): boolean {
  return error instanceof ConnectError && error.code === Code.PermissionDenied;
}
