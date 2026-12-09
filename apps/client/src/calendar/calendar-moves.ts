import type { Box, PageSize } from "@foyer/shared";
import { pageIdOf } from "../page/open-page";
import type { FittedPage } from "../page/page-fit";
import { type CalendarSpan, type CalendarView, calendarPage } from "./calendar-view";

/** How the Calendar moves from one view to the next: `along` to a later day, week or month, `way`
 *  1, or an earlier one, `way` -1, which comes in from the side it lies on; `in` to a shorter span,
 *  which grows out of where the day lies on the longer one; or `out` to a longer span, into which
 *  the day shrinks. */
export type CalendarMove = { kind: "along"; way: 1 | -1 } | { kind: "in" } | { kind: "out" };

/** A box on the screen, in points from the window's top-left corner. */
export type Rect = { x: number; y: number; width: number; height: number };

/** How a view is moved and scaled around its middle: by `x` and `y` screen points, `scale` times
 *  its size. */
export type Moved = { x: number; y: number; scale: number };

/** How a view lies at rest. */
export const unmoved: Moved = { x: 0, y: 0, scale: 1 };

/** How long moving along takes: the shown paper slides off, then the next slides in. Together
 *  they take as long as any other change of place. */
export const alongMilliseconds = { out: 120, in: 200 };

/** The share of the way out a paper let go of by a finger still has to go, at least, so that it
 *  never leaves in a jump. */
const leastOutShare = 0.3;

const spanOrder: Record<CalendarSpan, number> = { day: 0, week: 1, month: 2 };

/** How the Calendar moves from `from` to `to`, or null when it shows the same page, as when a
 *  month picks another of its days. On a phone, where the pile lays and takes back papers on its
 *  own, only moving along a paper, or along the list, moves. */
export function calendarMove(
  from: CalendarView,
  to: CalendarView,
  wide: boolean,
): CalendarMove | null {
  const samePaper = from.span === to.span && (from.page ?? false) === (to.page ?? false);
  if (!wide && !samePaper) return null;
  if (from.span !== to.span)
    return spanOrder[to.span] < spanOrder[from.span] ? { kind: "in" } : { kind: "out" };
  if (pageIdOf(calendarPage(from)) === pageIdOf(calendarPage(to))) return null;
  return { kind: "along", way: to.date > from.date ? 1 : -1 };
}

/** How long a paper slides out that a finger let go of `share` of its width the way it leaves,
 *  from `alongMilliseconds.out` for a paper at rest. */
export function outMilliseconds(share: number): number {
  return alongMilliseconds.out * Math.max(leastOutShare, Math.min(1, 1 - share));
}

/** How a view lying at `rest` is moved and scaled around its middle so that what lies at `from`
 *  lies at `to` instead, as large as fits there. A view grows out of a day's box from
 *  `carried(rest, rest, day)`, and shrinks its day into where the day was from
 *  `carried(rest, day, there)`. */
export function carried(rest: Rect, from: Rect, to: Rect): Moved {
  if (!(from.width > 0 && from.height > 0 && to.width > 0 && to.height > 0)) return unmoved;
  const scale = Math.min(to.width / from.width, to.height / from.height);
  const middle = middleOf(rest);
  const fromMiddle = middleOf(from);
  const toMiddle = middleOf(to);
  return {
    x: toMiddle.x - middle.x - scale * (fromMiddle.x - middle.x),
    y: toMiddle.y - middle.y - scale * (fromMiddle.y - middle.y),
    scale,
  };
}

/** Where `box`, in the points of a page of `size`, lies on the screen, when the page lies as
 *  `fitted` says at the foot of `paper`, under any bars above it. */
export function onScreen(paper: Rect, fitted: FittedPage, size: PageSize, box: Box): Rect {
  const scale = size.width > 0 ? fitted.width / size.width : 0;
  const left = paper.x + fitted.left;
  const top = paper.y + paper.height - fitted.deskHeight + fitted.top;
  return {
    x: left + box.x * scale,
    y: top + box.y * scale,
    width: box.width * scale,
    height: box.height * scale,
  };
}

function middleOf({ x, y, width, height }: Rect): { x: number; y: number } {
  return { x: x + width / 2, y: y + height / 2 };
}
