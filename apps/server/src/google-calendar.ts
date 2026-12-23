import { env } from "cloudflare:workers";
import { answerAsFakeGoogle } from "./fake-google";
import { type GoogleClient, googleClient, readIdToken } from "./google";

/** The permission Foyer asks for to make and use calendars: only those it creates itself. */
export const calendarScope = "https://www.googleapis.com/auth/calendar.app.created";

/** The permissions Foyer asks for, only once a member wants to, to list their other calendars and
 *  read their events. */
export const otherCalendarsScopes = [
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events.readonly",
] as const;

/** Whether permissions Google granted let Foyer list a member's other calendars and read them. */
export function readsOtherCalendars(scopes: readonly string[]): boolean {
  const broad = [
    "https://www.googleapis.com/auth/calendar",
    "https://www.googleapis.com/auth/calendar.readonly",
  ];
  if (scopes.some((scope) => broad.includes(scope))) return true;
  return otherCalendarsScopes.every((scope) => scopes.includes(scope));
}

const authorizationEndpoint = "https://accounts.google.com/o/oauth2/v2/auth";
const fakeAuthorizationPath = "/auth/dev/google";
const tokenEndpoint = "https://oauth2.googleapis.com/token";
const revocationEndpoint = "https://oauth2.googleapis.com/revoke";
const calendarsEndpoint = "https://www.googleapis.com/calendar/v3/calendars";
const calendarListEndpoint = "https://www.googleapis.com/calendar/v3/users/me/calendarList";

const fakeClient: GoogleClient = { id: "fake-google-client", secret: "fake-google-client-secret" };

/** Whether connecting Google Calendar uses the fake Google in `fake-google.ts` instead of Google:
 *  wherever people can sign in without Google, that is locally and in tests. */
export function usesFakeGoogle(): boolean {
  return env.DEV_SIGN_IN === "1";
}

/** The client that asks for calendar access: the one people sign in with, or, with the fake Google,
 *  a stand-in when that isn't set. Null, logging why, when Google isn't set up. */
export function calendarClient(): GoogleClient | null {
  if (!usesFakeGoogle()) return googleClient();
  const id = env.GOOGLE_CLIENT_ID?.trim();
  const secret = env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : fakeClient;
}

/** The address that asks Google who the account is, preferring `accountHint`, for lasting access to
 *  the calendars Foyer creates, added to what it gave before, and with `otherCalendars` to read its
 *  other ones. With the fake Google, it's the fake's page on the backend at `origin`. */
export function connectingAddress(
  client: GoogleClient,
  request: {
    origin: string;
    redirectUri: string;
    state: string;
    codeChallenge: string;
    accountHint: string;
    otherCalendars?: boolean;
  },
): string {
  const address = new URL(
    usesFakeGoogle() ? `${request.origin}${fakeAuthorizationPath}` : authorizationEndpoint,
  );
  const parameters = new URLSearchParams({
    client_id: client.id,
    redirect_uri: request.redirectUri,
    response_type: "code",
    scope: ["openid", calendarScope, ...(request.otherCalendars ? otherCalendarsScopes : [])].join(
      " ",
    ),
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state: request.state,
    code_challenge: request.codeChallenge,
    code_challenge_method: "S256",
  });
  if (request.accountHint) parameters.set("login_hint", request.accountHint);
  address.search = parameters.toString();
  return address.toString();
}

/** Access to a Google account's calendars that Google granted. */
export type GrantedAccess = {
  /** Google's id for the account. */
  subject: string;
  /** The permissions granted, which may leave out some that were asked for. */
  scopes: string[];
  refreshToken: string | null;
  accessToken: string;
  expiresAt: number;
};

/** Exchanges the code that Google sent back for the access it grants. Throws when Google refuses
 *  the code or its answer isn't for this client. */
export async function grantedAccessFor(
  client: GoogleClient,
  answer: { code: string; codeVerifier: string; redirectUri: string },
): Promise<GrantedAccess> {
  const response = await askGoogle(
    new Request(tokenEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code: answer.code,
        code_verifier: answer.codeVerifier,
        client_id: client.id,
        client_secret: client.secret,
        redirect_uri: answer.redirectUri,
        grant_type: "authorization_code",
      }),
    }),
  );
  if (!response.ok) {
    throw new Error(`Google refused the code, with ${response.status}: ${await response.text()}`);
  }
  const granted = (await response.json()) as TokenAnswer;
  if (typeof granted.id_token !== "string") throw new Error("Google's answer has no ID token");
  const claims = readIdToken(granted.id_token);
  if (claims.aud !== client.id) throw new Error("Google's ID token is for another client");
  if (typeof claims.sub !== "string") throw new Error("Google's ID token has no account id");
  const { accessToken, expiresAt } = accessIn(granted);
  return {
    subject: claims.sub,
    scopes: typeof granted.scope === "string" ? granted.scope.split(" ") : [],
    refreshToken: typeof granted.refresh_token === "string" ? granted.refresh_token : null,
    accessToken,
    expiresAt,
  };
}

/** What became of asking Google for something: its answer, or that it no longer accepts Foyer's
 *  access, or that it failed for another reason, which may pass. */
export type GoogleAnswer<T> = { ok: T } | { revoked: true } | { failed: string };

/** A new access token for the access a refresh token holds, with Google's id for the account that
 *  gave it when Google says, or that Google no longer accepts it. */
export async function refreshAccess(
  client: GoogleClient,
  refreshToken: string,
): Promise<GoogleAnswer<{ accessToken: string; expiresAt: number; subject: string | null }>> {
  const response = await askGoogleSafely(
    new Request(tokenEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        refresh_token: refreshToken,
        client_id: client.id,
        client_secret: client.secret,
        grant_type: "refresh_token",
      }),
    }),
  );
  if ("failed" in response) return response;
  const { ok } = response;
  if (ok.status === 400 || ok.status === 401) {
    const { error } = (await ok.json().catch(() => ({}))) as { error?: unknown };
    if (error === "invalid_grant") return { revoked: true };
  }
  if (!ok.ok) return { failed: `Google answered ${ok.status} to a refresh` };
  const refreshed = (await ok.json()) as TokenAnswer;
  const { sub } = typeof refreshed.id_token === "string" ? readIdToken(refreshed.id_token) : {};
  return { ok: { ...accessIn(refreshed), subject: typeof sub === "string" ? sub : null } };
}

/** Revokes all the access a token's account gave Foyer, so Google stops accepting every token it
 *  gave for that account so far, those of a newer connection included. */
export async function revokeAccess(token: string): Promise<GoogleAnswer<null>> {
  const response = await askGoogleSafely(
    new Request(revocationEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }),
    }),
  );
  if ("failed" in response) return response;
  if (response.ok.ok || response.ok.status === 400) return { ok: null };
  return { failed: `Google answered ${response.ok.status} to a revocation` };
}

/** What became of a call to Google's Calendar API: as `GoogleAnswer`, or the calendar or event is
 *  gone, the access token wasn't accepted, an event's id is taken or it changed since its etag,
 *  Google refused the call as invalid, or it dropped the sync token. */
export type CalendarAnswer<T> =
  | GoogleAnswer<T>
  | { gone: true }
  | { unauthorized: true }
  | { conflict: true }
  | { changedSince: true }
  | { invalid: string }
  | { tokenDropped: true };

/** Creates a calendar in the account an access token is for, and returns Google's id for it. */
export async function createCalendar(
  accessToken: string,
  calendar: { name: string; timeZone: string },
): Promise<CalendarAnswer<string>> {
  const answer = await callCalendars(accessToken, calendarsEndpoint, "POST", {
    summary: calendar.name,
    timeZone: calendar.timeZone,
  });
  if (!("ok" in answer)) return answer;
  const { id } = answer.ok as { id?: unknown };
  return typeof id === "string" ? { ok: id } : { failed: "Google's new calendar has no id" };
}

/** Whether a calendar that Foyer created still exists. */
export async function findCalendar(
  accessToken: string,
  calendarId: string,
): Promise<CalendarAnswer<null>> {
  const address = `${calendarsEndpoint}/${encodeURIComponent(calendarId)}`;
  const answer = await callCalendars(accessToken, address, "GET");
  return "ok" in answer ? { ok: null } : answer;
}

/** Renames a calendar that Foyer created. */
export async function renameCalendar(
  accessToken: string,
  calendarId: string,
  name: string,
): Promise<CalendarAnswer<null>> {
  const address = `${calendarsEndpoint}/${encodeURIComponent(calendarId)}`;
  const answer = await callCalendars(accessToken, address, "PATCH", { summary: name });
  return "ok" in answer ? { ok: null } : answer;
}

/** Deletes a calendar that Foyer created, with everything in it. */
export async function deleteCalendar(
  accessToken: string,
  calendarId: string,
): Promise<CalendarAnswer<null>> {
  const address = `${calendarsEndpoint}/${encodeURIComponent(calendarId)}`;
  const answer = await callCalendars(accessToken, address, "DELETE");
  return "ok" in answer ? { ok: null } : answer;
}

/** An event as Google's Calendar API sends it, with the fields Foyer reads. A repeating event's
 *  series has `recurrence`, and each of its occurrences `recurringEventId`, the series' id. */
export type GoogleEvent = {
  id: string;
  status?: string;
  etag?: string;
  summary?: string;
  description?: string;
  start?: GoogleEventTime;
  end?: GoogleEventTime;
  created?: string;
  updated?: string;
  recurrence?: string[];
  recurringEventId?: string;
  /** When an occurrence's series has it, which doesn't change when it's moved. */
  originalStartTime?: GoogleEventTime;
  /** Who can see what it is: "private" when only its calendar's owners can. */
  visibility?: string;
  /** Who it's with, the account the access is for marked `self`. */
  attendees?: { self?: boolean; responseStatus?: string }[];
};

/** How many of a series' occurrences Google sends at most in one page, its largest page. */
export const instancesPerPage = 2500;

/** When an event starts or ends: a day for an all-day event, which ends the day after its last,
 *  or a moment, as RFC 3339. */
export type GoogleEventTime = { date?: string; dateTime?: string; timeZone?: string };

/** One page of a calendar's events, and where the next page or the next read starts. */
export type EventPage = {
  events: GoogleEvent[];
  nextPageToken?: string;
  nextSyncToken?: string;
  /** The calendar's time zone. */
  timeZone?: string;
};

/** The fields Foyer writes to an event, as Google's Calendar API takes them. */
export type GoogleEventFields = Pick<GoogleEvent, "summary" | "description"> & {
  start: GoogleEventTime | NullableTime;
  end: GoogleEventTime | NullableTime;
};

type NullableTime = { date: string | null; dateTime: string | null; timeZone?: string | null };

/** Some of an event's fields to change: `recurrence` is null for one that stops repeating, and
 *  `status` brings back one date of a series that was cancelled. */
export type GoogleEventChanges = Partial<GoogleEventFields> & {
  recurrence?: string[] | null;
  status?: "confirmed";
};

/** Reads one page of a calendar's events: every event when `syncToken` is empty, or the ones
 *  that changed since the read that gave it, including those deleted. */
export async function listEvents(
  accessToken: string,
  calendarId: string,
  from: { syncToken?: string; pageToken?: string },
): Promise<CalendarAnswer<EventPage>> {
  const query = new URLSearchParams({ maxResults: "250" });
  if (from.syncToken) query.set("syncToken", from.syncToken);
  if (from.pageToken) query.set("pageToken", from.pageToken);
  const answer = await callCalendars(accessToken, `${eventsAddress(calendarId)}?${query}`, "GET");
  if ("status" in answer && from.syncToken && answer.status === 410) return { tokenDropped: true };
  if (!("ok" in answer)) return answer;
  const page = answer.ok as {
    items?: unknown;
    nextPageToken?: unknown;
    nextSyncToken?: unknown;
    timeZone?: unknown;
  };
  return {
    ok: {
      events: Array.isArray(page.items) ? (page.items as GoogleEvent[]) : [],
      ...(typeof page.nextPageToken === "string" ? { nextPageToken: page.nextPageToken } : {}),
      ...(typeof page.nextSyncToken === "string" ? { nextSyncToken: page.nextSyncToken } : {}),
      ...(typeof page.timeZone === "string" ? { timeZone: page.timeZone } : {}),
    },
  };
}

/** Reads one page of the occurrences of a repeating series that happen at least partly between
 *  two moments, in milliseconds since 1970, leaving out those deleted. */
export async function listInstances(
  accessToken: string,
  calendarId: string,
  seriesId: string,
  from: { timeMin: number; timeMax: number; pageToken?: string },
): Promise<CalendarAnswer<EventPage>> {
  const query = new URLSearchParams({
    maxResults: String(instancesPerPage),
    timeMin: new Date(from.timeMin).toISOString(),
    timeMax: new Date(from.timeMax).toISOString(),
  });
  if (from.pageToken) query.set("pageToken", from.pageToken);
  const address = `${eventAddress(calendarId, seriesId)}/instances?${query}`;
  const answer = await callCalendars(accessToken, address, "GET");
  if (!("ok" in answer)) return answer;
  const page = answer.ok as { items?: unknown; nextPageToken?: unknown };
  return {
    ok: {
      events: Array.isArray(page.items) ? (page.items as GoogleEvent[]) : [],
      ...(typeof page.nextPageToken === "string" ? { nextPageToken: page.nextPageToken } : {}),
    },
  };
}

/** The occurrence of a repeating series that its rule has at `originalStart`, a day or a moment as
 *  RFC 3339, even if it's cancelled, or null when there's none. */
export async function findInstance(
  accessToken: string,
  calendarId: string,
  seriesId: string,
  originalStart: string,
): Promise<CalendarAnswer<GoogleEvent | null>> {
  const query = new URLSearchParams({ originalStart, showDeleted: "true" });
  const address = `${eventAddress(calendarId, seriesId)}/instances?${query}`;
  const answer = await callCalendars(accessToken, address, "GET");
  if (!("ok" in answer)) return answer;
  const { items } = answer.ok as { items?: unknown };
  return { ok: (Array.isArray(items) ? (items as GoogleEvent[]) : [])[0] ?? null };
}

/** A calendar in the account an access token is for, as Google lists it for that account: its id,
 *  its name there, and whether the account only sees when it's busy in it. */
export type ListedCalendar = { id: string; name: string; busyOnly: boolean };

/** Reads one page of the calendars in the account an access token is for, as Google Calendar
 *  lists them, leaving out those hidden there. */
export async function listCalendars(
  accessToken: string,
  pageToken?: string,
): Promise<CalendarAnswer<{ calendars: ListedCalendar[]; nextPageToken?: string }>> {
  const query = new URLSearchParams({ maxResults: "250" });
  if (pageToken) query.set("pageToken", pageToken);
  const answer = await callCalendars(accessToken, `${calendarListEndpoint}?${query}`, "GET");
  if (!("ok" in answer)) return answer;
  const page = answer.ok as { items?: unknown; nextPageToken?: unknown };
  const items = Array.isArray(page.items) ? page.items : [];
  return {
    ok: {
      calendars: items.flatMap((item) => {
        const listed = listedCalendarOf(item);
        return listed ? [listed] : [];
      }),
      ...(typeof page.nextPageToken === "string" ? { nextPageToken: page.nextPageToken } : {}),
    },
  };
}

/** One calendar in the account an access token is for, as Google lists it for that account. */
export async function readListedCalendar(
  accessToken: string,
  calendarId: string,
): Promise<CalendarAnswer<ListedCalendar>> {
  const address = `${calendarListEndpoint}/${encodeURIComponent(calendarId)}`;
  const answer = await callCalendars(accessToken, address, "GET");
  if (!("ok" in answer)) return answer;
  const listed = listedCalendarOf(answer.ok);
  return listed ? { ok: listed } : { failed: "Google's calendar has no id" };
}

function listedCalendarOf(item: unknown): ListedCalendar | null {
  const entry = item as {
    id?: unknown;
    summary?: unknown;
    summaryOverride?: unknown;
    accessRole?: unknown;
    deleted?: unknown;
  } | null;
  if (typeof entry?.id !== "string" || entry.deleted === true) return null;
  const names = [entry.summaryOverride, entry.summary, entry.id];
  const name = names.find((each): each is string => typeof each === "string" && each.trim() !== "");
  return { id: entry.id, name: name ?? entry.id, busyOnly: entry.accessRole === "freeBusyReader" };
}

/** Reads one page of the events in a calendar that happen at least partly between two moments, in
 *  milliseconds since 1970, each occurrence of a repeating event on its own, leaving out those
 *  deleted. */
export async function listEventsBetween(
  accessToken: string,
  calendarId: string,
  from: { timeMin: number; timeMax: number; pageToken?: string },
): Promise<CalendarAnswer<EventPage>> {
  const query = new URLSearchParams({
    maxResults: String(instancesPerPage),
    singleEvents: "true",
    timeMin: new Date(from.timeMin).toISOString(),
    timeMax: new Date(from.timeMax).toISOString(),
  });
  if (from.pageToken) query.set("pageToken", from.pageToken);
  const answer = await callCalendars(accessToken, `${eventsAddress(calendarId)}?${query}`, "GET");
  if (!("ok" in answer)) return answer;
  const page = answer.ok as { items?: unknown; nextPageToken?: unknown };
  return {
    ok: {
      events: Array.isArray(page.items) ? (page.items as GoogleEvent[]) : [],
      ...(typeof page.nextPageToken === "string" ? { nextPageToken: page.nextPageToken } : {}),
    },
  };
}

/** Reads one event of a calendar. */
export async function readEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
): Promise<CalendarAnswer<GoogleEvent>> {
  const answer = await callCalendars(accessToken, eventAddress(calendarId, eventId), "GET");
  return "ok" in answer ? { ok: answer.ok as GoogleEvent } : answer;
}

/** Creates an event in a calendar, with an id that Foyer chose, so that sending it again finds the
 *  id taken instead of making a second event. */
export async function insertEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  fields: GoogleEventFields & Pick<GoogleEventChanges, "recurrence">,
): Promise<CalendarAnswer<GoogleEvent>> {
  const body = { id: eventId, ...fields };
  const answer = await callCalendars(accessToken, eventsAddress(calendarId), "POST", body);
  return "ok" in answer ? { ok: answer.ok as GoogleEvent } : answer;
}

/** Changes the fields given of an event, unless it changed in Google since the version its
 *  etag names. Its other fields stay as they are. */
export async function patchEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  etag: string,
  fields: GoogleEventChanges,
): Promise<CalendarAnswer<GoogleEvent>> {
  const address = eventAddress(calendarId, eventId);
  const answer = await callCalendars(accessToken, address, "PATCH", fields, { "If-Match": etag });
  return "ok" in answer ? { ok: answer.ok as GoogleEvent } : answer;
}

/** Moves an event to another calendar in the same account, keeping its id. */
export async function moveEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
  destination: string,
): Promise<CalendarAnswer<GoogleEvent>> {
  const query = new URLSearchParams({ destination });
  const address = `${eventAddress(calendarId, eventId)}/move?${query}`;
  const answer = await callCalendars(accessToken, address, "POST");
  return "ok" in answer ? { ok: answer.ok as GoogleEvent } : answer;
}

/** Deletes an event from a calendar. */
export async function deleteEvent(
  accessToken: string,
  calendarId: string,
  eventId: string,
): Promise<CalendarAnswer<null>> {
  const answer = await callCalendars(accessToken, eventAddress(calendarId, eventId), "DELETE");
  return "ok" in answer ? { ok: null } : answer;
}

function eventsAddress(calendarId: string): string {
  return `${calendarsEndpoint}/${encodeURIComponent(calendarId)}/events`;
}

function eventAddress(calendarId: string, eventId: string): string {
  return `${eventsAddress(calendarId)}/${encodeURIComponent(eventId)}`;
}

type TokenAnswer = {
  access_token?: unknown;
  expires_in?: unknown;
  refresh_token?: unknown;
  scope?: unknown;
  id_token?: unknown;
};

function accessIn(granted: TokenAnswer): { accessToken: string; expiresAt: number } {
  if (typeof granted.access_token !== "string") {
    throw new Error("Google's answer has no access token");
  }
  const lifetime = typeof granted.expires_in === "number" ? granted.expires_in : 0;
  return { accessToken: granted.access_token, expiresAt: Date.now() + lifetime * 1000 };
}

async function callCalendars(
  accessToken: string,
  address: string,
  method: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<CalendarAnswer<unknown> | { gone: true; status: number }> {
  const response = await askGoogleSafely(
    new Request(address, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );
  if ("failed" in response) return response;
  const { ok } = response;
  if (ok.status === 401) return { unauthorized: true };
  if (ok.status === 404 || ok.status === 410) return { gone: true, status: ok.status };
  if (ok.status === 409) return { conflict: true };
  if (ok.status === 412) return { changedSince: true };
  if (ok.status === 400) return { invalid: await ok.text() };
  if (!ok.ok) {
    const reason = await ok.text().catch(() => "");
    return { failed: `Google's Calendar API answered ${ok.status}: ${reason}` };
  }
  if (ok.status === 204) return { ok: null };
  return { ok: await ok.json().catch(() => null) };
}

async function askGoogleSafely(request: Request): Promise<{ ok: Response } | { failed: string }> {
  try {
    return { ok: await askGoogle(request) };
  } catch (error) {
    return { failed: `Couldn't reach Google: ${error}` };
  }
}

function askGoogle(request: Request): Promise<Response> {
  return usesFakeGoogle() ? answerAsFakeGoogle(request) : fetch(request);
}
