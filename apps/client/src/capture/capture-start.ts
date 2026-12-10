import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import type { CaptureStart } from "../shell/capture-place";
import { shortDay } from "../tasks/row-details";

/** What a capture makes: a task, as it opens, a note or an event. */
export type CaptureKind = "task" | "note" | "event";

/** Where a capture of a `kind` goes from `start`, once the parts someone `dropped` are gone: the
 *  space, unless it's the Inbox or not among the member's `spaces` any more, such as once it's
 *  archived, and unless it's a note, the date. Null means the Inbox, or no date. */
export function startOfCapture(
  start: CaptureStart,
  spaces: readonly Space[],
  dropped: { space: boolean; date: boolean },
  kind: CaptureKind = "task",
): { space: Space | null; date: string | null } {
  const space = dropped.space
    ? undefined
    : spaces.find(({ id, kind }) => id === start.spaceId && kind !== SpaceKind.INBOX);
  const date = kind !== "note" && !dropped.date ? start.date : undefined;
  return { space: space ?? null, date: date || null };
}

/** The day a capture is dated, as a list's second line says it: Today, or such as "Fri 4 Dec". */
export function captureDay(date: string, today: string, locale?: string): string {
  return date === today ? "Today" : shortDay(date, locale);
}

/** What the capture says once it has added a task titled `title` where it went, such as
 *  "Added “Bins out” to Home", or "Added “Bins out” to Inbox, dated today". */
export function addedTo(
  title: string,
  { space, date }: { space: Pick<Space, "name"> | null; date: string | null },
  today: string,
  locale?: string,
): string {
  const dated = date ? `, dated ${date === today ? "today" : shortDay(date, locale)}` : "";
  return `Added “${title.trim()}” to ${space ? space.name : "Inbox"}${dated}`;
}
