import { isIsoDate, isTimeOfDay, minutesOf } from "@foyer/shared";
import { CalendarState, type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { EventTimeDraft } from "../calendar/events";
import { byCardOrder } from "../cards/card-order";
import { describeTime } from "../page/calendar-date";
import type { CaptureStart } from "../shell/capture-place";
import type { RepeatChoice } from "../tasks/repeats";
import { shortDay } from "../tasks/row-details";

/** What a capture makes: a task, as it opens, a note or an event. */
export type CaptureKind = "task" | "note" | "event";

/** When a captured task is, as picked: its day, as in 2026-12-15, and its time, as in 19:00, each
 *  empty for none, and how it repeats. */
export type TaskWhen = { date: string; time: string; repeat: RepeatChoice };

/** A task that doesn't repeat. */
export const neverRepeats: RepeatChoice = { rule: null, from: "schedule" };

/** Where a capture of a `kind` goes: the space `picked` since it opened, else the view's `start`,
 *  else the Inbox, among the member's `spaces`. An event goes only in a space with a Google
 *  calendar, else the one `lastEvent` was added to on this device, else the first, or nowhere. */
export function captureSpace(
  kind: CaptureKind,
  start: CaptureStart,
  spaces: readonly Space[],
  picked: string | undefined,
  lastEvent: string | null = null,
): Space | null {
  const among = captureSpaces(kind, spaces);
  const found = [picked, start.spaceId, ...(kind === "event" ? [lastEvent] : [])]
    .map((id) => among.find((space) => space.id === id))
    .find((space) => space !== undefined);
  if (found) return found;
  if (kind === "event") return among[0] ?? null;
  return spaces.find(({ kind }) => kind === SpaceKind.INBOX) ?? null;
}

/** The spaces a capture of a `kind` can go to, in the order of their cards: any that isn't
 *  archived, and for an event, those with a Google calendar. */
export function captureSpaces(kind: CaptureKind, spaces: readonly Space[]): Space[] {
  const open = spaces.filter(({ archived }) => !archived);
  return (kind === "event" ? spacesForEvents(open) : open).sort(byCardOrder);
}

function spacesForEvents(spaces: readonly Space[]): Space[] {
  return spaces.filter(({ calendarState }) => calendarState !== CalendarState.NONE);
}

/** A space's name in the capture: the Inbox's, or the space's own. */
export function spaceName(space: Pick<Space, "kind" | "name">): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

/** When a task captured from `start` is, before anything is picked: on the day the view says, with
 *  no time. */
export function startingWhen(start: CaptureStart): TaskWhen {
  return { date: start.date ?? "", time: "", repeat: neverRepeats };
}

/** Why a task can't be captured at `when`, or null when it can: a day that isn't a date, or a time
 *  that isn't hours and minutes. A time needs a day. */
export function whenProblem({ date, time }: Pick<TaskWhen, "date" | "time">): string | null {
  if (date !== "" && !isIsoDate(date)) return "A date is a day, as in 2026-11-17.";
  if (time !== "" && !isTimeOfDay(time)) return "A time is hours and minutes, as in 19:00.";
  if (time !== "" && date === "") return "A time needs a day.";
  return null;
}

/** A task's `when` as `sync.addTask` takes it, or nothing when it has no day. */
export function datedFor({
  date,
  time,
}: Pick<TaskWhen, "date" | "time">): { date: string; time: number | null } | null {
  if (whenProblem({ date, time }) || date === "") return null;
  return { date, time: time === "" ? null : minutesOf(time) };
}

/** A day as the capture's chip says it: its weekday and number, such as "Fri 11", with its month,
 *  such as "Mon 4 Jan", outside the month `today` is in. */
export function chipDay(date: string, today: string, locale?: string): string {
  if (date.slice(0, 7) !== today.slice(0, 7)) return shortDay(date, locale);
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const parts = new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric" }).formatToParts(
    new Date(year, month - 1, day),
  );
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((found) => found.type === type)?.value;
  return `${part("weekday")} ${part("day")}`;
}

/** What a task's chip says of when it is, such as "Tue 15 · 19:00", or null with no day yet. */
export function taskWhenChip(
  when: Pick<TaskWhen, "date" | "time">,
  today: string,
  locale?: string,
): string | null {
  const dated = datedFor(when);
  if (!dated) return null;
  const day = chipDay(dated.date, today, locale);
  return dated.time === null ? day : `${day} · ${describeTime(dated.time, locale)}`;
}

/** What an event's chip says of when it is: its day and its start and end, such as
 *  "Sat 12 · 19:00–20:00", or its days when it's all day, or null when its fields don't say. */
export function eventWhenChip(
  draft: EventTimeDraft,
  today: string,
  locale?: string,
): string | null {
  const { allDay, startsOn, endsOn, startTime, endTime } = draft;
  if (!isIsoDate(startsOn) || !isIsoDate(endsOn)) return null;
  const first = chipDay(startsOn, today, locale);
  const last = chipDay(endsOn, today, locale);
  if (allDay) return startsOn === endsOn ? first : `${first} – ${last}`;
  if (!isTimeOfDay(startTime) || !isTimeOfDay(endTime)) return null;
  const [starts, ends] = [startTime, endTime].map((time) => describeTime(minutesOf(time), locale));
  return startsOn === endsOn
    ? `${first} · ${starts}–${ends}`
    : `${first} · ${starts} – ${last} · ${ends}`;
}

/** What the capture says once it has added `title` in `space`, such as "“Picture hooks” is in
 *  Home". */
export function addedTo(title: string, space: Pick<Space, "kind" | "name">): string {
  return `“${title.trim()}” is in ${spaceName(space)}`;
}

/** What the capture says once it has added several tasks at once to `space`. */
export function addedSeveralTo(count: number, space: Pick<Space, "kind" | "name">): string {
  return `${count} tasks are in ${spaceName(space)}`;
}
