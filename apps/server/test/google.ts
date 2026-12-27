import { runInDurableObject } from "cloudflare:test";
import { vi } from "vitest";
import { fakeGoogle } from "../src/fake-google";
import { type Device, runAlarm, theStore } from "./device";

/** The permissions Foyer asks for. */
export const allScopes = [
  "openid",
  "https://www.googleapis.com/auth/calendar.app.created",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events.readonly",
].join(" ");

const minute = 60_000;

/** What a test sees of an event in Google: its title, when it is, and how it repeats. */
export type Seen = { title: string; from: string; to: string; repeats?: string };

/** A member's Google account, with the calendar Foyer keeps there. */
export class Account {
  constructor(
    readonly device: Device,
    readonly subject = device.memberId,
  ) {}

  /** Gives Foyer access, as someone who turns on Google Calendar from Madrid does, and waits until
   *  everything is there. */
  async connect({ scope = allScopes, timeZone = "Europe/Madrid", account = this.subject } = {}) {
    const connected = await theStore().connectGoogle(this.device.memberId, {
      subject: this.subject,
      code: fakeGoogle.codeFor(account, scope),
      codeVerifier: "verifier",
      redirectUri: "https://foyer.test/auth/google/callback",
      timeZone,
    });
    await work();
    return connected;
  }

  /** Google's id for the one calendar Foyer keeps in the account. */
  get calendarId(): string {
    const [[id] = [], ...others] = [...fakeGoogle.calendars].filter(
      ([, calendar]) => calendar.subject === this.subject && calendar.madeByFoyer,
    );
    if (!id || others.length > 0) {
      throw new Error(`The account has ${id ? others.length + 1 : 0} Foyer calendars.`);
    }
    return id;
  }

  /** Google's events in it: single ones, series, and the dates changed in a series. */
  get events() {
    return fakeGoogle.eventsOf(this.calendarId);
  }

  /** The event with a title. */
  event(title: string) {
    const found = this.events.filter(({ summary }) => summary === title);
    if (found.length !== 1 || !found[0]) {
      throw new Error(`There are ${found.length} events called “${title}”.`);
    }
    return found[0];
  }

  /** What the calendar shows, soonest first: single events, and each series once. */
  get sees(): Seen[] {
    return this.events
      .filter(({ recurringEventId }) => recurringEventId === undefined)
      .map(({ summary = "", start, end, recurrence }) => ({
        title: summary,
        from: start.date ?? start.dateTime ?? "",
        to: end.date ?? end.dateTime ?? "",
        ...(recurrence ? { repeats: recurrence.join(" ") } : {}),
      }))
      .sort((a, b) => (a.from < b.from ? -1 : 1));
  }

  /** The moments or days a series is on in the calendar until one, as its people see them. */
  dates(title: string, until: string): string[] {
    const series = this.events.find(({ summary, recurrence }) => summary === title && recurrence);
    return fakeGoogle
      .instancesOf(this.calendarId, series?.id ?? "", { to: Date.parse(until) })
      .map(({ start }) => start.date ?? start.dateTime ?? "")
      .sort();
  }

  /** Adds an event as its person does in Google Calendar, and waits until Foyer has it. */
  async add(fields: Parameters<typeof fakeGoogle.addEvent>[1]) {
    const event = fakeGoogle.addEvent(this.calendarId, fields);
    await readGoogle();
    return event;
  }

  /** Changes an event as its person does in Google Calendar, and waits until Foyer has it. */
  async change(eventId: string, fields: Parameters<typeof fakeGoogle.changeEvent>[2]) {
    fakeGoogle.changeEvent(this.calendarId, eventId, fields);
    await readGoogle();
  }

  /** Changes a series from one of its days on, as its person does in Google Calendar with “this and
   *  following events”, and waits until Foyer has it. */
  async changeFrom(
    title: string,
    day: string,
    fields: Parameters<typeof fakeGoogle.changeFrom>[2],
  ) {
    const later = fakeGoogle.changeFrom(this.calendarId, this.dateOf(title, day), fields);
    await readGoogle();
    return later;
  }

  /** Deletes an event as its person does in Google Calendar, and waits until Foyer knows. */
  async remove(eventId: string) {
    fakeGoogle.removeEvent(this.calendarId, eventId);
    await readGoogle();
  }

  /** Google's id for one date of a series. */
  dateOf(title: string, day: string): string {
    const series = this.events.find(({ summary, recurrence }) => summary === title && recurrence);
    const dates = fakeGoogle.instancesOf(this.calendarId, series?.id ?? "");
    const found = dates.find(({ id }) => id.includes(`_${day.replaceAll("-", "")}`));
    if (!found) throw new Error(`“${title}” isn't on ${day}.`);
    return found.id;
  }
}

/** Lets the store do everything it has to by now. */
export async function work(): Promise<void> {
  for (let runs = 0; runs < 50; runs += 1) {
    const at = await runInDurableObject(theStore(), (_, state) => state.storage.getAlarm());
    if (at === null || at > Date.now()) return;
    await runAlarm();
  }
  throw new Error("The store never stopped having something to do.");
}

/** Moves the clock on to when the store next has something to do, and lets it. The test must have set
 *  the clock. */
export async function workNext(): Promise<void> {
  const at = await runInDurableObject(theStore(), (_, state) => state.storage.getAlarm());
  if (at === null) throw new Error("The store has nothing to do.");
  if (at > Date.now()) vi.setSystemTime(at);
  await work();
}

/** Has the store read every Google calendar, as it does by itself every few minutes. */
export async function readGoogle(): Promise<void> {
  passTime(15 * minute);
  await runAlarm();
  await work();
}

/** Moves the clock on. The test must have set it. */
export function passTime(milliseconds: number): void {
  vi.setSystemTime(Date.now() + milliseconds);
}
