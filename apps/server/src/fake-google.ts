import { newId } from "@foyer/shared";
import { type FakeOccurrence, fakeOccurrences, momentIn } from "./fake-series";
import { theHouseholdName } from "./households";
import { toBase64Url } from "./secrets";

/** A calendar that the fake Google holds: the account it's in, the household it's seen from, its
 *  name, its time zone and its events by id, including those deleted. `version` counts its events'
 *  changes, and sync tokens from before `droppedBefore` are no longer accepted. */
export type FakeCalendar = {
  subject: string;
  household: string;
  /** Whether Foyer made it: one it didn't is only read. */
  madeByFoyer: boolean;
  /** Whether its account only sees when it's busy in it. */
  busyOnly?: boolean;
  name: string;
  timeZone: string;
  events: Map<string, FakeEvent>;
  version: number;
  droppedBefore: number;
};

/** An event that the fake Google holds, as Google's Calendar API sends it, with the version of its
 *  calendar that last changed it. A series has `recurrence`, and an occurrence of one, which the
 *  fake holds only once it's changed or deleted, `recurringEventId`. */
export type FakeEvent = {
  id: string;
  status: "confirmed" | "cancelled";
  etag: string;
  summary?: string;
  description?: string;
  start: FakeEventTime;
  end: FakeEventTime;
  created: string;
  updated: string;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: FakeEventTime;
  attendees?: { self?: boolean; responseStatus?: string }[];
  version: number;
};

/** When a fake event starts or ends: a day, or a moment as RFC 3339, with the time zone a series
 *  with times repeats in. */
export type FakeEventTime = { date?: string; dateTime?: string; timeZone?: string };

/** The fields of an event that a test sets as if someone changed it in Google Calendar. */
export type FakeEventFields = Partial<
  Pick<FakeEvent, "summary" | "description" | "start" | "end" | "recurrence" | "attendees">
>;

/** The account that the fake Google's page offers besides the one asked for. */
export const fakeOtherAccount = "fake-google-other-account";

/** Stands in for Google's token and revocation endpoints and Calendar API, so agents, web checks
 *  and tests connect without Google. Its codes and tokens name their account and household, so
 *  they survive a restart; calendars, events and revoked access are only kept in memory. */
export class FakeGoogle {
  /** The calendars it holds, by id. */
  readonly calendars = new Map<string, FakeCalendar>();
  /** While true, every request fails, as when Google can't be reached. */
  down = false;
  /** While true, Google refuses every event it's asked to create or change as invalid. */
  refusingEvents = false;
  /** While true, Google fails to answer for an account's list of calendars. */
  failingToList = false;
  /** While true, Google refreshes access without saying whose it is. */
  refreshingWithoutAccount = false;
  /** How many revocations Google has answered since the last reset. */
  revocationsAnswered = 0;
  readonly #justDeleted = new Map<string, { calendar: FakeCalendar; until: number }>();
  readonly #grants = new Map<string, Holder>();
  readonly #revoked = new Set<string>();
  readonly #refusedCalendars = new Set<string>();

  /** A code that the token endpoint exchanges for access to an account, with the permissions in
   *  `scope`, separated by spaces, given to a household: the one household unless named. */
  codeFor(subject: string, scope: string, household = theHouseholdName): string {
    return `fake-code.${encode(JSON.stringify({ subject, scope, household }))}`;
  }

  /** Stops accepting every access given to an account so far, as when its owner removes Foyer's
   *  access in their Google account or any one of its tokens is revoked: only the access given to
   *  `household` when it's named. */
  revokeAccessOf(subject: string, household?: string): void {
    for (const [grant, holder] of this.#grants) {
      if (gaveTo(holder, subject, household)) this.#revoked.add(grant);
    }
  }

  /** Whether any access given to an account is still accepted: to `household` when it's named. */
  hasAccess(subject: string, household?: string): boolean {
    return [...this.#grants].some(
      ([grant, holder]) => gaveTo(holder, subject, household) && !this.#revoked.has(grant),
    );
  }

  /** Refuses every calendar a household asks for, as when its accounts have made too many lately, or
   *  no longer does. */
  refuseCalendars(refused: boolean, household = theHouseholdName): void {
    if (refused) this.#refusedCalendars.add(household);
    else this.#refusedCalendars.delete(household);
  }

  /** Whether it refuses every calendar a household asks for. */
  refusesCalendars(household: string): boolean {
    return this.#refusedCalendars.has(household);
  }

  /** The calendars Foyer made in an account. */
  calendarsOf(subject: string): FakeCalendar[] {
    return [...this.calendars.values()].filter(
      (calendar) => calendar.subject === subject && calendar.madeByFoyer,
    );
  }

  /** Adds a calendar that Foyer didn't make to an account, as seen from a household, as if someone
   *  made it in Google Calendar, subscribed to it or had it shared with them, and returns its id.
   *  With `busyOnly`, the account only sees when it's busy in it. */
  addOtherCalendar(
    subject: string,
    name: string,
    { household = theHouseholdName, busyOnly = false, timeZone = "UTC" } = {},
  ): string {
    const id = `fake-other-${newId()}@group.calendar.google.com`;
    this.calendars.set(id, {
      subject,
      household,
      madeByFoyer: false,
      busyOnly,
      name,
      timeZone,
      events: new Map(),
      version: 0,
      droppedBefore: 0,
    });
    return id;
  }

  /** The permissions an account gave a household, in access Google still accepts. */
  grantedScopesOf(subject: string, household: string): string[] {
    const scopes = [...this.#grants]
      .filter(([grant, holder]) => gaveTo(holder, subject, household) && !this.#revoked.has(grant))
      .flatMap(([, holder]) => (holder.scope ?? "").split(" "));
    return [...new Set(scopes)].filter((scope) => scope !== "");
  }

  /** The events in a calendar that aren't deleted, or none when it doesn't exist: single events,
   *  repeating series, and the occurrences changed in their series. */
  eventsOf(calendarId: string): FakeEvent[] {
    const events = this.calendars.get(calendarId)?.events.values() ?? [];
    return [...events].filter(({ status }) => status !== "cancelled");
  }

  /** The occurrences of a repeating series that aren't deleted and happen at least partly between
   *  two moments, in milliseconds since 1970, soonest first, as Google lists a series' instances. */
  instancesOf(
    calendarId: string,
    seriesId: string,
    between: { from?: number; to?: number } = {},
  ): FakeEvent[] {
    const calendar = this.#calendar(calendarId);
    const series = calendar.events.get(seriesId);
    if (!series?.recurrence || series.status === "cancelled") return [];
    const { from = Number.NEGATIVE_INFINITY, to = Date.now() + 3 * 365 * day } = between;
    return fakeOccurrences(series, calendar.timeZone, to)
      .map((occurrence) => {
        const id = `${seriesId}_${occurrence.suffix}`;
        return calendar.events.get(id) ?? occurrenceMadeFrom(series, occurrence);
      })
      .filter((event) => event.status !== "cancelled")
      .filter((event) => {
        const [start, end] = [event.start, event.end].map(momentOf);
        return (end ?? 0) > from && (start ?? 0) < to;
      });
  }

  /** Adds an event to a calendar, as if someone added it in Google Calendar, and returns it. */
  addEvent(calendarId: string, fields: FakeEventFields): FakeEvent {
    const calendar = this.#calendar(calendarId);
    const now = new Date().toISOString();
    const event: FakeEvent = {
      id: `google${newId().replaceAll("-", "")}`,
      status: "confirmed",
      etag: "",
      start: {},
      end: {},
      created: now,
      updated: now,
      version: 0,
    };
    calendar.events.set(event.id, event);
    this.changeEvent(calendarId, event.id, fields);
    return event;
  }

  /** Changes a single event, a series or one occurrence, as if someone did in Google Calendar. A
   *  series gives its new title, description and length even to occurrences with their own, and
   *  drops the changed ones that its new time or rule doesn't have. */
  changeEvent(calendarId: string, eventId: string, fields: FakeEventFields): void {
    const isNew = !this.#calendar(calendarId).events.has(eventId);
    const event = this.#held(calendarId, eventId);
    this.#change(calendarId, event, { ...event, ...fields }, isNew);
  }

  /** Deletes an event, as if someone deleted it in Google Calendar: a single event, a whole series
   *  with its changed occurrences, or one occurrence of a series, which goes with its last one. */
  removeEvent(calendarId: string, eventId: string): void {
    const removed = this.#held(calendarId, eventId);
    const series = this.#seriesOf(calendarId, removed);
    if (series) {
      removed.status = "cancelled";
      if (this.#hasOccurrences(calendarId, series)) {
        this.#touchSeries(calendarId, series);
        return;
      }
    }
    for (const event of this.#withOccurrences(calendarId, series ?? removed)) {
      event.status = "cancelled";
      this.#touch(calendarId, event);
    }
  }

  /** Deletes a calendar, as if someone deleted it in Google Calendar. For a minute, Google still
   *  answers for it as if only its events were deleted, though its account no longer lists it. */
  deleteCalendar(calendarId: string): void {
    const calendar = this.#calendar(calendarId);
    for (const event of calendar.events.values()) {
      event.status = "cancelled";
      this.#touch(calendarId, event);
    }
    this.calendars.delete(calendarId);
    this.#justDeleted.set(calendarId, { calendar, until: Date.now() + answersOnceDeletedFor });
  }

  /** Moves an event, or a whole series with its changed occurrences, to another calendar, keeping
   *  its id, as if someone moved it in Google Calendar, where a calendar shared with them can be in
   *  another account. */
  moveEvent(calendarId: string, eventId: string, destinationId: string): FakeEvent {
    const event = this.#held(calendarId, eventId);
    const destination = this.#calendar(destinationId);
    let moved: FakeEvent | undefined;
    for (const each of this.#withOccurrences(calendarId, event)) {
      const copy: FakeEvent = { ...each, start: { ...each.start }, end: { ...each.end } };
      destination.events.set(each.id, copy);
      this.#touch(destinationId, copy);
      each.status = "cancelled";
      this.#touch(calendarId, each);
      if (each === event) moved = copy;
    }
    return moved ?? event;
  }

  /** Stops accepting a calendar's sync tokens given so far, as Google sometimes does, so the next
   *  read must read every event again. */
  dropSyncTokens(calendarId: string): void {
    const calendar = this.#calendar(calendarId);
    calendar.droppedBefore = calendar.version + 1;
  }

  /** Forgets everything, as a fresh start would. */
  reset(): void {
    this.calendars.clear();
    this.#justDeleted.clear();
    this.#grants.clear();
    this.#revoked.clear();
    this.#refusedCalendars.clear();
    this.down = false;
    this.refusingEvents = false;
    this.failingToList = false;
    this.refreshingWithoutAccount = false;
    this.revocationsAnswered = 0;
  }

  #calendar(calendarId: string): FakeCalendar {
    const calendar = this.calendars.get(calendarId);
    if (!calendar) throw new Error(`There's no calendar ${calendarId}`);
    return calendar;
  }

  #held(calendarId: string, eventId: string): FakeEvent {
    const calendar = this.#calendar(calendarId);
    const event = calendar.events.get(eventId) ?? this.#occurrenceOf(calendar, eventId);
    if (!event) throw new Error(`Calendar ${calendarId} has no event ${eventId}`);
    calendar.events.set(eventId, event);
    return event;
  }

  #occurrenceOf(calendar: FakeCalendar, eventId: string): FakeEvent | null {
    const split = eventId.lastIndexOf("_");
    const series = calendar.events.get(eventId.slice(0, split));
    if (split < 0 || !series?.recurrence || series.status === "cancelled") return null;
    const suffix = eventId.slice(split + 1);
    const due = Date.parse(
      suffix.replace(
        /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z)?$/,
        (_, y, m, d, h, i, s) =>
          h === undefined ? `${y}-${m}-${d}` : `${y}-${m}-${d}T${h}:${i}:${s}Z`,
      ),
    );
    if (Number.isNaN(due)) return null;
    const found = fakeOccurrences(series, calendar.timeZone, due + 1).find(
      (occurrence) => occurrence.suffix === suffix,
    );
    return found ? occurrenceMadeFrom(series, found) : null;
  }

  #withOccurrences(calendarId: string, event: FakeEvent): FakeEvent[] {
    if (!event.recurrence) return [event];
    const held = [...this.#calendar(calendarId).events.values()];
    return [event, ...held.filter(({ recurringEventId }) => recurringEventId === event.id)];
  }

  #seriesOf(calendarId: string, { recurringEventId = "" }: FakeEvent): FakeEvent | null {
    return this.#calendar(calendarId).events.get(recurringEventId) ?? null;
  }

  #hasOccurrences(calendarId: string, series: FakeEvent): boolean {
    if (!series.recurrence?.some((line) => /COUNT=|UNTIL=/i.test(line))) return true;
    const { events, timeZone } = this.#calendar(calendarId);
    return fakeOccurrences(series, timeZone, Number.POSITIVE_INFINITY).some(
      ({ suffix }) => events.get(`${series.id}_${suffix}`)?.status !== "cancelled",
    );
  }

  #change(calendarId: string, event: FakeEvent, changed: FakeEvent, isNew: boolean): void {
    const before = { ...event };
    if (!isNew && sameAnswer(before, changed)) return;
    const wasCancelled = before.status === "cancelled";
    Object.assign(event, changed);
    if (!changed.recurrence?.length) delete event.recurrence;
    this.#calendar(calendarId).events.set(event.id, event);
    const series = this.#seriesOf(calendarId, event);
    if (series && (isNew || wasCancelled)) this.#touchSeries(calendarId, series);
    else if (before.recurrence) this.#changeOccurrences(calendarId, before, event);
    else this.#touch(calendarId, event);
  }

  #touchSeries(calendarId: string, series: FakeEvent): void {
    for (const event of this.#withOccurrences(calendarId, series)) this.#touch(calendarId, event);
  }

  #changeOccurrences(calendarId: string, before: FakeEvent, series: FakeEvent): void {
    const { events, timeZone } = this.#calendar(calendarId);
    this.#touch(calendarId, series);
    const held = [...events.values()].filter(
      ({ id }) => isOccurrenceId(id) && id.slice(0, id.lastIndexOf("_")) === series.id,
    );
    const until = Math.max(...held.map(({ start }) => momentOf(start) ?? 0)) + 366 * day;
    const regular = new Map(
      fakeOccurrences(series, timeZone, until).map((each) => [each.suffix, each]),
    );
    for (const event of held) {
      const occurrence = regular.get(event.id.slice(event.id.lastIndexOf("_") + 1));
      if (!occurrence) {
        if (isOccurrenceItsSeriesLeft(event)) continue;
        event.status = "cancelled";
        delete event.recurringEventId;
        delete event.originalStartTime;
      } else if (isOccurrenceItsSeriesLeft(event)) {
        Object.assign(event, occurrenceMadeFrom(series, occurrence));
      } else {
        if (before.summary !== series.summary) event.summary = series.summary ?? "";
        if (before.description !== series.description) event.description = series.description ?? "";
        if (lengthOf(before) !== lengthOf(series)) event.end = endAfter(event, lengthOf(series));
      }
      this.#touch(calendarId, event);
    }
  }

  #touch(calendarId: string, event: FakeEvent): void {
    const calendar = this.#calendar(calendarId);
    calendar.version += 1;
    event.version = calendar.version;
    event.etag = `"${calendar.version}-${newId()}"`;
    const updated = Math.max(Date.now(), Date.parse(event.updated) + 1);
    event.updated = new Date(updated).toISOString();
  }

  /** Answers a request made to Google, as Google would. */
  async answer(request: Request): Promise<Response> {
    if (this.down) return new Response("Google is down", { status: 503 });
    const url = new URL(request.url);
    const address = `${url.origin}${url.pathname}`;
    if (address === "https://oauth2.googleapis.com/token" && request.method === "POST") {
      return this.#token(await formIn(request));
    }
    if (address === "https://oauth2.googleapis.com/revoke" && request.method === "POST") {
      return this.#revoke(await formIn(request));
    }
    if (url.origin === "https://www.googleapis.com" && url.pathname.startsWith(calendarsPath)) {
      return this.#calendarsCall(request, url);
    }
    if (url.origin === "https://www.googleapis.com" && url.pathname.startsWith(calendarListPath)) {
      return this.#calendarListCall(request, url);
    }
    return new Response(null, { status: 404 });
  }

  #token(form: URLSearchParams): Response {
    if (form.get("grant_type") === "authorization_code") {
      const granted = decodeCode(form.get("code") ?? "");
      if (!granted) return Response.json({ error: "invalid_grant" }, { status: 400 });
      const grant = newId();
      this.#grants.set(grant, granted);
      return Response.json({
        access_token: token("access", granted, grant),
        expires_in: accessLifetimeSeconds,
        refresh_token: token("refresh", granted, grant),
        scope: granted.scope,
        token_type: "Bearer",
        id_token: idToken(granted.subject, form.get("client_id") ?? ""),
      });
    }
    if (form.get("grant_type") === "refresh_token") {
      const held = this.#accepted(form.get("refresh_token") ?? "", "refresh");
      if (!held) return Response.json({ error: "invalid_grant" }, { status: 400 });
      return Response.json({
        access_token: token("access", held, held.grant),
        expires_in: accessLifetimeSeconds,
        token_type: "Bearer",
        ...(!this.refreshingWithoutAccount && {
          id_token: idToken(held.subject, form.get("client_id") ?? ""),
        }),
      });
    }
    return Response.json({ error: "unsupported_grant_type" }, { status: 400 });
  }

  #revoke(form: URLSearchParams): Response {
    this.revocationsAnswered += 1;
    const read = readToken(form.get("token") ?? "");
    if (!read || this.#revoked.has(read.grant)) {
      return Response.json({ error: "invalid_token" }, { status: 400 });
    }
    this.#revoked.add(read.grant);
    this.revokeAccessOf(read.subject, read.household);
    return new Response(null, { status: 200 });
  }

  async #calendarsCall(request: Request, url: URL): Promise<Response> {
    const bearer = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const held = this.#accepted(bearer, "access");
    if (!held) return Response.json({ error: { code: 401 } }, { status: 401 });
    const [calendarId = "", collection, eventId, action] = url.pathname
      .slice(calendarsPath.length + 1)
      .split("/")
      .map(decodeURIComponent);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    if (calendarId === "" && request.method === "POST") {
      if (this.#refusedCalendars.has(held.household)) return tooManyCalendars();
      const id = `fake-${newId()}@group.calendar.google.com`;
      const calendar: FakeCalendar = {
        subject: held.subject,
        household: held.household,
        madeByFoyer: true,
        name: String(body.summary ?? ""),
        timeZone: String(body.timeZone ?? "UTC"),
        events: new Map(),
        version: 0,
        droppedBefore: 0,
      };
      this.calendars.set(id, calendar);
      return Response.json(calendarAnswer(id, calendar));
    }
    const calendar = this.calendars.get(calendarId);
    if (!calendar) return this.#answerOnceDeleted(request, url, calendarId, collection, eventId);
    if (calendar.subject !== held.subject) return notFound();
    if (!calendar.madeByFoyer) {
      if (calendar.household !== held.household) return notFound();
      if (!allows(held, eventsReadScopes)) return forbidden();
      if (collection !== "events" || eventId !== undefined || request.method !== "GET") {
        return forbidden();
      }
      return this.#listOtherEvents(calendarId, calendar, url);
    }
    if (collection === "events") {
      return this.#eventsCall(request, url, { calendarId, calendar, eventId, action, body });
    }
    if (collection !== undefined) return notFound();
    if (request.method === "PATCH") {
      if (typeof body.summary === "string") calendar.name = body.summary;
      return Response.json(calendarAnswer(calendarId, calendar));
    }
    if (request.method === "GET") return Response.json(calendarAnswer(calendarId, calendar));
    if (request.method === "DELETE") {
      this.deleteCalendar(calendarId);
      return new Response(null, { status: 204 });
    }
    return new Response(null, { status: 405 });
  }

  #answerOnceDeleted(
    request: Request,
    url: URL,
    calendarId: string,
    collection: string | undefined,
    eventId: string | undefined,
  ): Response {
    const deleted = this.#justDeleted.get(calendarId);
    if (!deleted || deleted.until <= Date.now() || request.method !== "GET") return notFound();
    const { calendar } = deleted;
    if (collection === undefined) return Response.json(calendarAnswer(calendarId, calendar));
    if (eventId === undefined) return this.#listEvents(calendar, url);
    const event = calendar.events.get(eventId);
    return event ? Response.json(eventAnswer(event)) : notFound();
  }

  #eventsCall(
    request: Request,
    url: URL,
    call: {
      calendarId: string;
      calendar: FakeCalendar;
      eventId: string | undefined;
      action: string | undefined;
      body: Record<string, unknown>;
    },
  ): Response {
    const { calendarId, calendar, eventId, action, body } = call;
    if (eventId === undefined) {
      if (request.method === "GET") return this.#listEvents(calendar, url);
      if (request.method !== "POST") return new Response(null, { status: 405 });
      const id = String(body.id ?? `google${newId().replaceAll("-", "")}`);
      if (!/^[a-v0-9]{5,1024}$/.test(id)) return invalid("Invalid resource id value.");
      if (calendar.events.has(id)) return Response.json({ error: { code: 409 } }, { status: 409 });
      const now = new Date().toISOString();
      const event: FakeEvent = {
        id,
        status: "confirmed",
        etag: "",
        start: {},
        end: {},
        created: now,
        updated: now,
        version: 0,
      };
      applyFields(event, body);
      const problem = this.#eventProblem(event);
      if (problem) return invalid(problem);
      calendar.events.set(id, event);
      this.#touch(calendarId, event);
      return Response.json(eventAnswer(event));
    }
    const isNew = !calendar.events.has(eventId);
    const event = calendar.events.get(eventId) ?? this.#occurrenceOf(calendar, eventId);
    if (!event) return isOccurrenceId(eventId) ? invalid("Bad Request") : notFound();
    if (action === "instances" && request.method === "GET") {
      if (!event.recurrence) return notFound();
      if (event.status === "cancelled") return new Response(null, { status: 410 });
      return this.#listInstances(calendarId, calendar, eventId, url);
    }
    if (action === "move" && request.method === "POST") {
      if (event.status === "cancelled") return notFound();
      if (event.recurringEventId) return invalid("Cannot change the organizer of an instance.");
      const destinationId = url.searchParams.get("destination") ?? "";
      const destination = this.calendars.get(destinationId);
      if (!destination || destination.subject !== calendar.subject) return notFound();
      return Response.json(eventAnswer(this.moveEvent(calendarId, eventId, destinationId)));
    }
    if (action !== undefined) return notFound();
    if (request.method === "GET") return Response.json(eventAnswer(event));
    const isBroughtBack = event.recurringEventId !== undefined && body.status === "confirmed";
    if (request.method === "PATCH" && isOccurrenceItsSeriesLeft(event))
      return invalid("Bad Request");
    if (event.status === "cancelled" && !isBroughtBack) return new Response(null, { status: 410 });
    if (request.method === "DELETE") {
      this.removeEvent(calendarId, eventId);
      return new Response(null, { status: 204 });
    }
    if (request.method !== "PATCH") return new Response(null, { status: 405 });
    const expected = request.headers.get("If-Match");
    if (expected !== null && expected !== event.etag) {
      return Response.json({ error: { code: 412 } }, { status: 412 });
    }
    const changed = { ...event, start: { ...event.start }, end: { ...event.end } };
    applyFields(changed, body);
    const problem = this.#eventProblem(changed);
    if (problem) return invalid(problem);
    this.#change(calendarId, event, changed, isNew);
    return Response.json(eventAnswer(event));
  }

  #instanceAt(calendar: FakeCalendar, seriesId: string, originalStart: string): FakeEvent[] {
    const series = calendar.events.get(seriesId);
    const at = Date.parse(originalStart);
    if (!series) return [];
    return fakeOccurrences(series, calendar.timeZone, at + 1)
      .filter((occurrence) => momentOf(occurrence.start) === at)
      .map((occurrence) => {
        const id = `${seriesId}_${occurrence.suffix}`;
        return calendar.events.get(id) ?? occurrenceMadeFrom(series, occurrence);
      });
  }

  #listInstances(calendarId: string, calendar: FakeCalendar, seriesId: string, url: URL) {
    const originalStart = url.searchParams.get("originalStart");
    if (originalStart !== null) {
      const deletedToo = url.searchParams.get("showDeleted") === "true";
      const found = this.#instanceAt(calendar, seriesId, originalStart).filter(
        ({ status }) => deletedToo || status !== "cancelled",
      );
      return Response.json({ kind: "calendar#events", items: found.map(eventAnswer) });
    }
    const momentIn = (name: string) => {
      const at = Date.parse(url.searchParams.get(name) ?? "");
      return Number.isNaN(at) ? undefined : at;
    };
    const from = momentIn("timeMin");
    const to = momentIn("timeMax");
    const instances = this.instancesOf(calendarId, seriesId, {
      ...(from === undefined ? {} : { from }),
      ...(to === undefined ? {} : { to }),
    });
    const pageSize = Math.min(Number(url.searchParams.get("maxResults") ?? "250") || 250, 2500);
    const offset = Number(url.searchParams.get("pageToken")?.replace(/^fake-page\./, "") ?? "0");
    const more = offset + pageSize < instances.length;
    return Response.json({
      kind: "calendar#events",
      timeZone: calendar.timeZone,
      items: instances.slice(offset, offset + pageSize).map(eventAnswer),
      ...(more ? { nextPageToken: `fake-page.${offset + pageSize}` } : {}),
    });
  }

  #calendarListCall(request: Request, url: URL): Response {
    const bearer = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const held = this.#accepted(bearer, "access");
    if (!held) return Response.json({ error: { code: 401 } }, { status: 401 });
    if (this.failingToList) return new Response("Google is down", { status: 503 });
    if (request.method !== "GET") return new Response(null, { status: 405 });
    const [calendarId] = url.pathname
      .slice(calendarListPath.length + 1)
      .split("/")
      .filter((part) => part !== "")
      .map(decodeURIComponent);
    const isOther = calendarId === undefined || !this.calendars.get(calendarId)?.madeByFoyer;
    if (isOther && !allows(held, calendarListScopes)) {
      return calendarId === undefined ? forbidden() : notFound();
    }
    const listed = [...this.calendars].filter(
      ([, calendar]) => calendar.subject === held.subject && calendar.household === held.household,
    );
    if (calendarId !== undefined) {
      const found = listed.find(([id]) => id === calendarId);
      return found ? Response.json(listEntry(...found)) : notFound();
    }
    return Response.json({
      kind: "calendar#calendarList",
      items: listed.map(([id, calendar]) => listEntry(id, calendar)),
    });
  }

  #listOtherEvents(calendarId: string, calendar: FakeCalendar, url: URL): Response {
    const momentIn = (name: string) => {
      const at = Date.parse(url.searchParams.get(name) ?? "");
      return Number.isNaN(at) ? undefined : at;
    };
    const from = momentIn("timeMin") ?? Number.NEGATIVE_INFINITY;
    const to = momentIn("timeMax") ?? Date.now() + 3 * 365 * day;
    const events = [...calendar.events.values()]
      .filter((event) => event.status !== "cancelled" && event.recurringEventId === undefined)
      .flatMap((event) =>
        event.recurrence ? this.instancesOf(calendarId, event.id, { from, to }) : [event],
      )
      .filter((event) => {
        const [start, end] = [event.start, event.end].map(momentOf);
        return (end ?? 0) > from && (start ?? 0) < to;
      })
      .sort((a, b) => (momentOf(a.start) ?? 0) - (momentOf(b.start) ?? 0))
      .map((event) => {
        const { summary: _, description: __, ...busy } = event;
        return calendar.busyOnly ? busy : event;
      });
    const pageSize = Math.min(Number(url.searchParams.get("maxResults") ?? "250") || 250, 2500);
    const offset = Number(url.searchParams.get("pageToken")?.replace(/^fake-page\./, "") ?? "0");
    const more = offset + pageSize < events.length;
    return Response.json({
      kind: "calendar#events",
      timeZone: calendar.timeZone,
      items: events.slice(offset, offset + pageSize).map(eventAnswer),
      ...(more ? { nextPageToken: `fake-page.${offset + pageSize}` } : {}),
    });
  }

  #listEvents(calendar: FakeCalendar, url: URL): Response {
    const pageToken = url.searchParams.get("pageToken");
    const syncToken = url.searchParams.get("syncToken");
    const pageSize = Number(url.searchParams.get("maxResults") ?? "250") || 250;
    let since: number | null = null;
    let offset = 0;
    if (pageToken) {
      const [sinceText = "", offsetText = "0"] = pageToken.replace(/^fake-page\./, "").split(".");
      since = sinceText === "full" ? null : Number(sinceText);
      offset = Number(offsetText);
    } else if (syncToken) {
      since = Number(syncToken.replace(/^fake-sync\./, ""));
      if (!Number.isInteger(since)) return invalid("Invalid sync token value.");
      if (since < calendar.droppedBefore) {
        return Response.json({ error: { code: 410 } }, { status: 410 });
      }
    }
    const events = [...calendar.events.values()]
      .filter((event) =>
        since === null
          ? event.status !== "cancelled" || isCancelledDate(calendar, event)
          : event.version > since,
      )
      .sort((a, b) => a.version - b.version);
    const page = events.slice(offset, offset + pageSize);
    const more = offset + pageSize < events.length;
    return Response.json({
      kind: "calendar#events",
      timeZone: calendar.timeZone,
      items: page.map(eventAnswer),
      ...(more
        ? { nextPageToken: `fake-page.${since ?? "full"}.${offset + pageSize}` }
        : { nextSyncToken: `fake-sync.${calendar.version}` }),
    });
  }

  #eventProblem(event: Record<string, unknown>): string | null {
    if (this.refusingEvents) return "Invalid event.";
    const start = event.start as FakeEventTime | undefined;
    const end = event.end as FakeEventTime | undefined;
    if (!start || !end) return "Missing time.";
    if (
      Boolean(start.date) !== Boolean(end.date) ||
      Boolean(start.dateTime) === Boolean(start.date)
    ) {
      return "Start and end times must either both be date or both be dateTime.";
    }
    const from = Date.parse(start.date ?? start.dateTime ?? "");
    const to = Date.parse(end.date ?? end.dateTime ?? "");
    if (Number.isNaN(from) || Number.isNaN(to)) return "Invalid time.";
    if (start.date ? to <= from : to < from) return "The specified time range is empty.";
    if (event.recurrence && start.dateTime && !start.timeZone) return "Missing time zone.";
    return null;
  }

  #accepted(text: string, kind: "access" | "refresh"): ({ grant: string } & Holder) | null {
    const read = readToken(text);
    if (!read || read.kind !== kind || this.#revoked.has(read.grant)) return null;
    return read.expiresAt > Date.now() ? read : null;
  }
}

/** The fake Google that the backend asks while `usesFakeGoogle()` says so. */
export const fakeGoogle = new FakeGoogle();

/** Answers a request made to Google with the fake Google. */
export function answerAsFakeGoogle(request: Request): Promise<Response> {
  return fakeGoogle.answer(request);
}

/** The fake Google's page that asks for calendar access, where the backend sends people to connect
 *  locally. It offers to continue as the account asked for, as another account, or without calendar
 *  access, and to cancel. Each returns to the backend as Google would. */
export function fakeConsentPage(url: URL, household: string): Response {
  const redirectUri = url.searchParams.get("redirect_uri") ?? "";
  if (!redirectUri.startsWith(`${url.origin}/`)) return new Response(null, { status: 400 });
  const state = url.searchParams.get("state") ?? "";
  const scope = url.searchParams.get("scope") ?? "";
  const account = url.searchParams.get("login_hint") || "fake-google-account";
  const back = (parameters: Record<string, string>) => {
    const address = new URL(redirectUri);
    for (const [name, value] of Object.entries({ ...parameters, state })) {
      address.searchParams.set(name, value);
    }
    return escapeHtml(address.toString());
  };
  const adding = url.searchParams.get("include_granted_scopes") === "true";
  const code = (subject: string, scopes: string) => {
    const granted = adding ? fakeGoogle.grantedScopesOf(subject, household) : [];
    const all = [...new Set([...granted, ...scopes.split(" ")])].join(" ");
    return fakeGoogle.codeFor(subject, all, household);
  };
  const asked = scope.split(" ");
  const asksOthers = asked.some((each) => eventsReadScopes.includes(each));
  const foyersOnly = asked.filter((each) => !otherCalendarsScopes.includes(each)).join(" ");
  const choices = [
    [`Continue as ${account}`, back({ code: code(account, scope) })],
    ...(asksOthers
      ? [
          [
            `Continue as ${account}, without reading other calendars`,
            back({ code: fakeGoogle.codeFor(account, foyersOnly, household) }),
          ],
        ]
      : []),
    ["Continue with another account", back({ code: code(fakeOtherAccount, scope) })],
    ["Continue without calendar access", back({ code: code(account, "openid") })],
    ["Cancel", back({ error: "access_denied" })],
  ];
  const page = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Fake Google</title></head>
<body style="font-family: sans-serif; padding: 24px">
<h1>Fake Google</h1>
<p>Stands in for Google while developing Foyer. Foyer asks to see, create, change and delete the calendars it creates${asksOthers ? ", and to see your other calendars and their events" : ""}.</p>
<ul>${choices.map(([label, href]) => `<li><a href="${href}">${escapeHtml(label ?? "")}</a></li>`).join("")}</ul>
</body>
</html>`;
  return new Response(page, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

/** A backend page of the fake Google's calendars a household made, to change them as if in Google:
 *  add, rename or delete an event, delete a calendar or drop its sync tokens, stop accepting an
 *  account's access, or refuse the calendars it asks for. Each change returns to the page. */
export async function fakeCalendarPage(request: Request, household: string): Promise<Response> {
  const url = new URL(request.url);
  if (request.method === "POST") {
    const form = await formIn(request);
    const calendarId = form.get("calendar") ?? "";
    const eventId = form.get("event") ?? "";
    try {
      switch (form.get("action")) {
        case "add-event":
          fakeGoogle.addEvent(
            calendarId,
            fakeEventFields(form, fakeGoogle.calendars.get(calendarId)),
          );
          break;
        case "change-description":
          fakeGoogle.changeEvent(calendarId, eventId, {
            description: form.get("description") ?? "",
          });
          break;
        case "change-title":
          fakeGoogle.changeEvent(calendarId, eventId, { summary: form.get("title") ?? "" });
          break;
        case "delete-event":
          fakeGoogle.removeEvent(calendarId, eventId);
          break;
        case "delete-calendar":
          fakeGoogle.deleteCalendar(calendarId);
          break;
        case "drop-sync-tokens":
          fakeGoogle.dropSyncTokens(calendarId);
          break;
        case "stop-accepting-access":
          fakeGoogle.revokeAccessOf(form.get("account") ?? "", household);
          break;
        case "refuse-calendars":
          fakeGoogle.refuseCalendars(form.get("refused") === "yes", household);
          break;
        case "add-calendar":
          fakeGoogle.addOtherCalendar(form.get("account") ?? "", form.get("name") ?? "", {
            household,
            busyOnly: form.get("busy-only") === "on",
          });
          break;
      }
    } catch (error) {
      return new Response(String(error), { status: 400 });
    }
    return new Response(null, { status: 303, headers: { Location: url.pathname } });
  }
  if (request.method !== "GET") return new Response(null, { status: 405 });

  const form = (action: string, fields: string, label: string, calendarId: string, eventId = "") =>
    `<form method="post" style="display: inline">
<input type="hidden" name="action" value="${action}">
<input type="hidden" name="calendar" value="${escapeHtml(calendarId)}">
<input type="hidden" name="event" value="${escapeHtml(eventId)}">
${fields}<button>${escapeHtml(label)}</button></form>`;
  const refuses = fakeGoogle.refusesCalendars(household);
  const refusing = `<p>${refuses ? "Refuses" : "Makes"} the calendars Foyer asks for.
<form method="post" style="display: inline">
<input type="hidden" name="action" value="refuse-calendars">
<input type="hidden" name="refused" value="${refuses ? "no" : "yes"}">
<button>${refuses ? "Make" : "Refuse"} new calendars</button></form></p>`;
  const made = [...fakeGoogle.calendars].filter(([, calendar]) => calendar.household === household);
  const accounts = [...new Set(made.map(([, calendar]) => calendar.subject))].map((account) => {
    const stop = `<form method="post" style="display: inline">
<input type="hidden" name="action" value="stop-accepting-access">
<input type="hidden" name="account" value="${escapeHtml(account)}">
<button>Stop accepting ${escapeHtml(account)}'s access</button></form>`;
    const add = `<form method="post" style="display: inline">
<input type="hidden" name="action" value="add-calendar">
<input type="hidden" name="account" value="${escapeHtml(account)}">
<input name="name" aria-label="Name of a calendar for ${escapeHtml(account)}" placeholder="Work" required>
<label><input type="checkbox" name="busy-only"> Only when busy</label>
<button>Add a calendar to ${escapeHtml(account)}</button></form>`;
    return fakeGoogle.hasAccess(account, household)
      ? `<li>${escapeHtml(account)}: access accepted ${stop} ${add}</li>`
      : `<li>${escapeHtml(account)}: access no longer accepted. Connecting again gives new access. ${add}</li>`;
  });
  const calendars = made.map(([id, calendar]) => {
    const kind = calendar.madeByFoyer
      ? ""
      : calendar.busyOnly
        ? ", only when busy"
        : ", not Foyer's";
    const name = `${calendar.name} (${calendar.subject}${kind})`;
    const events = fakeGoogle.eventsOf(id).map((event) => {
      const [from, to] = [event.start, event.end].map((time) => time.date ?? time.dateTime);
      const summary = escapeHtml(event.summary ?? "");
      const repeats = event.recurrence ? `, repeating ${event.recurrence.join(" ")}` : "";
      const one = event.recurringEventId ? ", one occurrence changed in its series" : "";
      const when = `${from} to ${to}${repeats}${one}`;
      const title = `<input name="title" aria-label="New title of ${summary}" value="${summary}">`;
      const about = escapeHtml(event.description ?? "");
      const description = `<input name="description" aria-label="New description of ${summary}" value="${about}">`;
      return `<li><strong>${escapeHtml(event.summary ?? "(No title)")}</strong>, ${escapeHtml(when)}
${form("change-title", title, "Change title", id, event.id)}
${form("change-description", description, "Change description", id, event.id)}
${form("delete-event", "", `Delete ${event.summary ?? "event"}`, id, event.id)}</li>`;
    });
    return `<section aria-label="${escapeHtml(name)}">
<h2>${escapeHtml(name)}</h2>
<p>Time zone: ${escapeHtml(calendar.timeZone)}</p>
<ul>${events.join("") || "<li>No events</li>"}</ul>
${form(
  "add-event",
  `<input name="title" aria-label="Title" placeholder="Title" required>
<input name="starts" aria-label="Starts" placeholder="2026-11-20 or 2026-11-20T19:00:00Z" required>
<input name="ends" aria-label="Ends" placeholder="2026-11-21 or 2026-11-20T20:00:00Z" required>
<input name="repeats" aria-label="Repeats" placeholder="Repeats, as FREQ=WEEKLY;BYDAY=TU">`,
  "Add event",
  id,
)}
${form("delete-calendar", "", "Delete calendar", id)}
${form("drop-sync-tokens", "", "Drop sync tokens", id)}
</section>`;
  });
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Fake Google Calendar</title></head>
<body style="font-family: sans-serif; padding: 24px">
<h1>Fake Google Calendar</h1>
<p>Stands in for Google Calendar while developing Foyer. All-day events end the day after their last day, as in Google. A repeating event repeats by an iCalendar rule, as FREQ=WEEKLY;BYDAY=TU or FREQ=DAILY;COUNT=5; changing its title or deleting it changes the whole series.</p>
${refusing}
${accounts.length > 0 ? `<h2>Accounts</h2>\n<ul>${accounts.join("")}</ul>` : ""}
${calendars.join("") || "<p>No calendars yet.</p>"}
</body>
</html>`;
  return new Response(html, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function fakeEventFields(form: URLSearchParams, calendar?: FakeCalendar): FakeEventFields {
  const repeats =
    form
      .get("repeats")
      ?.trim()
      .replace(/^RRULE:/i, "") ?? "";
  const zone = repeats && calendar ? { timeZone: calendar.timeZone } : {};
  const time = (value: string): FakeEventTime =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? { date: value } : { dateTime: value, ...zone };
  return {
    summary: form.get("title") ?? "",
    start: time(form.get("starts") ?? ""),
    end: time(form.get("ends") ?? ""),
    ...(repeats ? { recurrence: [`RRULE:${repeats}`] } : {}),
  };
}

const calendarsPath = "/calendar/v3/calendars";
const calendarListPath = "/calendar/v3/users/me/calendarList";

const broadScopes = [
  "https://www.googleapis.com/auth/calendar",
  "https://www.googleapis.com/auth/calendar.readonly",
];
const otherCalendarsScopes = [
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events.readonly",
];
const calendarListScopes = [...broadScopes, otherCalendarsScopes[0] ?? ""];
const eventsReadScopes = [...broadScopes, otherCalendarsScopes[1] ?? ""];

function allows(held: Holder, scopes: readonly string[]): boolean {
  const granted = (held.scope ?? "").split(" ");
  return scopes.some((scope) => granted.includes(scope));
}

function listEntry(id: string, calendar: FakeCalendar) {
  const accessRole = calendar.madeByFoyer
    ? "owner"
    : calendar.busyOnly
      ? "freeBusyReader"
      : "reader";
  return { kind: "calendar#calendarListEntry", id, summary: calendar.name, accessRole };
}

function forbidden(): Response {
  return Response.json(
    { error: { code: 403, message: "Insufficient Permission" } },
    { status: 403 },
  );
}

function tooManyCalendars(): Response {
  const message = "Calendar usage limits exceeded.";
  const errors = [{ domain: "usageLimits", reason: "quotaExceeded", message }];
  return Response.json({ error: { code: 403, message, errors } }, { status: 403 });
}

async function formIn(request: Request): Promise<URLSearchParams> {
  return new URLSearchParams(new TextDecoder().decode(await request.arrayBuffer()));
}

function calendarAnswer(id: string, calendar: FakeCalendar) {
  return { kind: "calendar#calendar", id, summary: calendar.name, timeZone: calendar.timeZone };
}

function eventAnswer({ version: _, ...event }: FakeEvent) {
  const { id, status, etag, recurringEventId, originalStartTime } = event;
  const known = status === "cancelled" ? { id, status, etag, recurringEventId } : event;
  const { summary, description, ...others } = known as Partial<FakeEvent>;
  return {
    kind: "calendar#event",
    ...others,
    ...(summary ? { summary } : {}),
    ...(description ? { description } : {}),
    ...(originalStartTime ? { originalStartTime } : {}),
  };
}

function sameAnswer(a: FakeEvent, b: FakeEvent): boolean {
  return JSON.stringify(eventAnswer(a)) === JSON.stringify(eventAnswer(b));
}

function isOccurrenceId(eventId: string): boolean {
  return /_\d{8}(T\d{6}Z)?$/.test(eventId);
}

function isOccurrenceItsSeriesLeft({ id, status, recurringEventId }: FakeEvent): boolean {
  return status === "cancelled" && recurringEventId === undefined && isOccurrenceId(id);
}

function lengthOf({ start, end }: FakeEvent): number {
  return (momentOf(end) ?? 0) - (momentOf(start) ?? 0);
}

function endAfter({ start, end }: FakeEvent, length: number): FakeEventTime {
  const at = new Date((momentOf(start) ?? 0) + length).toISOString();
  return end.date ? { date: at.slice(0, 10) } : { ...end, dateTime: at.replace(".000Z", "Z") };
}

function applyFields(event: FakeEvent, body: Record<string, unknown>): void {
  if (typeof body.summary === "string") event.summary = body.summary;
  if (typeof body.description === "string") {
    event.description = body.description.slice(0, descriptionLimit);
  }
  if (body.status === "confirmed") event.status = "confirmed";
  if (Array.isArray(body.recurrence)) event.recurrence = body.recurrence.map(String).sort();
  else if (body.recurrence === null) delete event.recurrence;
  for (const end of ["start", "end"] as const) {
    const time = body[end];
    if (time === undefined || time === null || typeof time !== "object") continue;
    const merged: Record<string, unknown> = { ...event[end], ...time };
    for (const [key, value] of Object.entries(merged)) if (value === null) delete merged[key];
    event[end] = atMoment(merged as FakeEventTime);
  }
}

function atMoment(time: FakeEventTime): FakeEventTime {
  const [, date = "", hours, minutes] =
    /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):00$/.exec(time.dateTime ?? "") ?? [];
  if (date === "" || !time.timeZone) return time;
  const at = momentIn(date, Number(hours) * 60 + Number(minutes), time.timeZone);
  return { ...time, dateTime: new Date(at).toISOString().replace(".000Z", "Z") };
}

const day = 24 * 60 * 60_000;

const answersOnceDeletedFor = 60_000;

const descriptionLimit = 8192;

function occurrenceMadeFrom(series: FakeEvent, occurrence: FakeOccurrence): FakeEvent {
  return {
    id: `${series.id}_${occurrence.suffix}`,
    status: "confirmed",
    etag: `"${series.version}-${occurrence.suffix}"`,
    ...(series.summary === undefined ? {} : { summary: series.summary }),
    ...(series.description === undefined ? {} : { description: series.description }),
    start: occurrence.start,
    end: occurrence.end,
    created: series.created,
    updated: series.updated,
    recurringEventId: series.id,
    originalStartTime: { ...occurrence.start },
    version: series.version,
  };
}

function momentOf(time: FakeEventTime): number | undefined {
  const at = Date.parse(time.dateTime ?? time.date ?? "");
  return Number.isNaN(at) ? undefined : at;
}

function notFound(): Response {
  return Response.json({ error: { code: 404 } }, { status: 404 });
}

function invalid(message: string): Response {
  return Response.json({ error: { code: 400, message } }, { status: 400 });
}

function idToken(subject: string, clientId: string): string {
  return [{ alg: "none" }, idClaims(subject, clientId)]
    .map((part) => encode(JSON.stringify(part)))
    .concat("fake-signature")
    .join(".");
}

function idClaims(subject: string, clientId: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  return { iss: "https://accounts.google.com", aud: clientId, sub: subject, exp };
}

const accessLifetimeSeconds = 3600;

type Holder = { subject: string; household: string; scope?: string };

function gaveTo(holder: Holder, subject: string, household?: string): boolean {
  return holder.subject === subject && (household === undefined || holder.household === household);
}

function token(kind: "access" | "refresh", holder: Holder, grant: string): string {
  const named = [holder.subject, holder.household, holder.scope ?? calendarScopeOnly];
  const parts = [`fake-${kind}`, encode(JSON.stringify(named)), grant];
  const expiresAt = Date.now() + accessLifetimeSeconds * 1000;
  return (kind === "access" ? [...parts, String(expiresAt), newId()] : parts).join(".");
}

function readToken(
  text: string,
): ({ kind: string; grant: string; expiresAt: number } & Holder) | null {
  const [prefix = "", held = "", grant = "", expiresAt = ""] = text.split(".");
  const kind = prefix.replace(/^fake-/, "");
  if (!prefix.startsWith("fake-") || !grant) return null;
  const holder = holderIn(held);
  const expiry = kind === "access" ? Number(expiresAt) : Number.POSITIVE_INFINITY;
  return holder === null ? null : { kind, ...holder, grant, expiresAt: expiry };
}

function holderIn(text: string): Holder | null {
  const decoded = decode(text);
  if (decoded === null) return null;
  try {
    const [subject, household, scope] = JSON.parse(decoded);
    if (typeof subject === "string" && typeof household === "string") {
      return { subject, household, scope: typeof scope === "string" ? scope : calendarScopeOnly };
    }
  } catch {}
  return { subject: decoded, household: theHouseholdName, scope: calendarScopeOnly };
}

const calendarScopeOnly = "openid https://www.googleapis.com/auth/calendar.app.created";

function decodeCode(code: string): ({ scope: string } & Holder) | null {
  if (!code.startsWith("fake-code.")) return null;
  try {
    const { subject, scope, household } = JSON.parse(decode(code.slice("fake-code.".length)) ?? "");
    if (typeof subject !== "string" || typeof scope !== "string") return null;
    return {
      subject,
      scope,
      household: typeof household === "string" ? household : theHouseholdName,
    };
  } catch {
    return null;
  }
}

function encode(text: string): string {
  return toBase64Url(new TextEncoder().encode(text));
}

function decode(text: string): string | null {
  try {
    const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
  } catch {
    return null;
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function isCancelledDate({ events }: FakeCalendar, { recurringEventId }: FakeEvent): boolean {
  const series = events.get(recurringEventId ?? "");
  return series !== undefined && series.status !== "cancelled";
}
