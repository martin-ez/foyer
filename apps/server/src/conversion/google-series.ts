import type { OutOfCalls } from "../event-sync";
import {
  type CalendarAnswer,
  type GoogleEvent,
  type GoogleEventTime,
  listInstances,
  readEvent,
} from "../google-calendar";
import type { TodaysSeries } from "./today";

/** One date of a repeating event, as Google lists it: its Google id, the time its rule gives it, and
 *  when it is. */
export type DateInGoogle = {
  id: string;
  original: GoogleEventTime | null;
  start: GoogleEventTime | null;
  end: GoogleEventTime | null;
};

/** A repeating event as Google has it, with every date it lists until the moment Foyer had read it
 *  to, or why it couldn't be read. */
export type SeriesInGoogle =
  | { seriesId: string; event: GoogleEvent; dates: DateInGoogle[] }
  | { seriesId: string; unread: string };

/** Calls Google for whoever holds a calendar, or answers that this run is out of calls. */
export type AskGoogle = <T>(
  call: (accessToken: string) => Promise<CalendarAnswer<T>>,
) => Promise<CalendarAnswer<T> | OutOfCalls>;

/** Reads one of today's repeating events from Google, changing nothing there, or null once the run
 *  is out of calls. */
export async function readSeries(
  ask: AskGoogle,
  { google_calendar_id, google_event_id, series_id, made_until }: TodaysSeries,
): Promise<SeriesInGoogle | null> {
  const seriesId = series_id;
  const found = await ask((token) => readEvent(token, google_calendar_id, google_event_id));
  if ("outOfCalls" in found) return null;
  if (!("ok" in found)) return { seriesId, unread: whyNot(found) };
  const { status, summary, description, start, end, created, recurrence } = found.ok;
  if (status === "cancelled") return { seriesId, unread: "It isn't in Google any more." };
  const event: GoogleEvent = {
    id: google_event_id,
    ...(summary === undefined ? {} : { summary }),
    ...(description === undefined ? {} : { description }),
    ...(start === undefined ? {} : { start }),
    ...(end === undefined ? {} : { end }),
    ...(created === undefined ? {} : { created }),
    recurrence: recurrence ?? [],
  };

  const dates: DateInGoogle[] = [];
  let pageToken: string | undefined;
  do {
    const page = await ask((token) =>
      listInstances(token, google_calendar_id, google_event_id, {
        timeMin: 0,
        timeMax: made_until ?? 0,
        ...(pageToken ? { pageToken } : {}),
      }),
    );
    if ("outOfCalls" in page) return null;
    if (!("ok" in page)) return { seriesId, unread: whyNot(page) };
    for (const { id, status: was, originalStartTime, start: from, end: to } of page.ok.events) {
      if (was === "cancelled") continue;
      dates.push({ id, original: originalStartTime ?? null, start: from ?? null, end: to ?? null });
    }
    pageToken = page.ok.nextPageToken;
  } while (pageToken);
  return { seriesId, event, dates };
}

function whyNot(answer: Exclude<CalendarAnswer<unknown>, { ok: unknown }>): string {
  if ("gone" in answer) return "It isn't in Google any more.";
  if ("invalid" in answer) return "Google wouldn't say how it repeats.";
  return "Foyer couldn't ask Google how it repeats.";
}
