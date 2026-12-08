import { pile } from "../design/tokens";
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

/** The papers waiting in the pile, front first, while `away` lie elsewhere, such as over the list
 *  or under a finger. */
export function pileOf(...away: (Paper | null)[]): Paper[] {
  return papers.filter((paper) => !away.includes(paper));
}

/** Where a card lies: in from the view's left edge, how wide it is, how much of it shows above
 *  the view's foot, and how far it's turned, in degrees. */
export type CardPlace = { left: number; width: number; shows: number; turn: number };

/** Where each of `count` cards lies, front first: in the pile in the corner, or `fanned` out
 *  across a view `width` points wide, left to right, with the card at `lifted`, under a finger,
 *  higher than the others. */
export function cardPlaces(
  count: number,
  width: number,
  fanned: boolean,
  lifted: number | null = null,
): CardPlace[] {
  if (!fanned) {
    return pile.slots
      .slice(0, count)
      .map(({ left, shows, turn }) => ({ left, shows, turn, width: pile.card.width }));
  }
  const { inset, gap, pairGap, shows, middle, turns } = pile.fanned;
  const across = (width - 2 * inset - 2 * gap) / 3;
  const shown = (index: number, usual: number) => (index === lifted ? pile.fanned.lifted : usual);
  if (count === 3) {
    return turns.three.map((turn, index) => ({
      left: inset + index * (across + gap),
      width: across,
      shows: shown(index, index === 1 ? middle : shows),
      turn,
    }));
  }
  const pair = count * across + (count - 1) * pairGap;
  const turned = count === 2 ? turns.two : [0];
  return Array.from({ length: count }, (_, index) => ({
    left: (width - pair) / 2 + index * (across + pairGap),
    width: across,
    shows: shown(index, shows),
    turn: turned[index] ?? 0,
  }));
}

/** The fanned card under a finger `x` points in from the view's left edge: the nearest card,
 *  so that sliding along always lifts one. */
export function cardAt(x: number, places: readonly CardPlace[]): number | null {
  if (places.length === 0) return null;
  const distances = places.map(({ left, width }) => Math.abs(x - (left + width / 2)));
  return distances.indexOf(Math.min(...distances));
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
