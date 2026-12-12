import type { CalendarView } from "./calendar-view";

/** A paper a phone lays over the Calendar's list: the day's page, the week or the month. */
export type Paper = "page" | "week" | "month";

/** The papers in the order the pile holds them, front first. */
export const papers: readonly Paper[] = ["page", "week", "month"];

/** The paper lying over the list in `view` on a phone, or null when the list lies alone. */
export function paperOf(view: CalendarView): Paper | null {
  if (view.span === "week" || view.span === "month") return view.span;
  return view.page ? "page" : null;
}

/** `view` with `paper` over its list, or with the list alone, on the same day. */
export function withPaper(view: CalendarView, paper: Paper | null): CalendarView {
  if (paper === "week" || paper === "month") return { span: paper, date: view.date };
  return paper === "page"
    ? { span: "day", date: view.date, page: true }
    : { span: "day", date: view.date };
}

/** The view a phone shows as the window narrows from a wide screen showing `view`: a day's page
 *  that had `spread` from beside its list lies over the list, and otherwise goes into the pile. A
 *  week or a month stays laid over the list. */
export function narrowedView(view: CalendarView, spread: boolean): CalendarView {
  return view.span === "day" ? withPaper(view, spread ? "page" : null) : view;
}

/** What the day page's card says under its name: how many events the day has, then "written on"
 *  once its page holds ink, or else the first event's title, such as "1 event · Parents' evening". */
export function dayPageLine(events: readonly string[], writtenOn: boolean): string {
  const count =
    events.length === 0
      ? "No events"
      : `${events.length} ${events.length === 1 ? "event" : "events"}`;
  if (writtenOn) return `${count} · written on`;
  const [first] = events;
  return first === undefined ? count : `${count} · ${first}`;
}
